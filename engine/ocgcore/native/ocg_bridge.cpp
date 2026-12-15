#include <node_api.h>
#include <sqlite3.h>
#include "ocgapi.h"
#include "ocgapi_constants.h"

#include <array>
#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <memory>
#include <random>
#include <string>
#include <unordered_map>
#include <vector>

namespace fs = std::filesystem;

struct EngineContext {
  sqlite3* database = nullptr;
  fs::path script_dir;
  uint64_t card_count = 0;
  uint64_t scripts_loaded = 0;
  std::string last_script_error;
};

struct DuelHandle {
  OCG_Duel duel = nullptr;
  EngineContext* context = nullptr;
};

static EngineContext g_context;
static std::unordered_map<std::string, DuelHandle> g_duels;
static uint64_t g_next_id = 1;

static void Throw(napi_env env, const char* message) {
  napi_throw_error(env, nullptr, message);
}

static bool ReadString(napi_env env, napi_value value, std::string& output) {
  size_t length = 0;
  if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) return false;
  output.resize(length + 1);
  if (napi_get_value_string_utf8(env, value, output.data(), output.size(), &length) != napi_ok) return false;
  output.resize(length);
  return true;
}

static bool ReadCardList(napi_env env, napi_value value, std::vector<uint32_t>& output, uint32_t min_length, uint32_t max_length) {
  bool is_array = false;
  if (napi_is_array(env, value, &is_array) != napi_ok || !is_array) return false;
  uint32_t length = 0;
  if (napi_get_array_length(env, value, &length) != napi_ok || length < min_length || length > max_length) return false;
  output.reserve(length);
  for (uint32_t i = 0; i < length; ++i) {
    napi_value item;
    uint32_t code = 0;
    if (napi_get_element(env, value, i, &item) != napi_ok || napi_get_value_uint32(env, item, &code) != napi_ok || code == 0) return false;
    output.push_back(code);
  }
  return true;
}

static bool CardExists(EngineContext* context, uint32_t code) {
  if (!context || !context->database) return false;
  sqlite3_stmt* statement = nullptr;
  if (sqlite3_prepare_v2(context->database, "SELECT 1 FROM datas WHERE id = ? LIMIT 1", -1, &statement, nullptr) != SQLITE_OK) return false;
  sqlite3_bind_int64(statement, 1, static_cast<sqlite3_int64>(code));
  const bool exists = sqlite3_step(statement) == SQLITE_ROW;
  sqlite3_finalize(statement);
  return exists;
}

static void CardReader(void* payload, uint32_t code, OCG_CardData* data) {
  auto* context = static_cast<EngineContext*>(payload);
  if (!context || !context->database || !data) return;
  *data = OCG_CardData{};
  sqlite3_stmt* statement = nullptr;
  // BabelCDB follows the standard YGOPro CDB schema: Pendulum scales are
  // packed in the high bytes of datas.level; Link markers are stored in
  // datas.def for Link monsters. They are not separate SQL columns.
  const char* sql = "SELECT alias, setcode, type, level, attribute, race, atk, def FROM datas WHERE id = ? LIMIT 1";
  if (sqlite3_prepare_v2(context->database, sql, -1, &statement, nullptr) != SQLITE_OK) return;
  sqlite3_bind_int64(statement, 1, static_cast<sqlite3_int64>(code));
  if (sqlite3_step(statement) == SQLITE_ROW) {
    data->code = code;
    data->alias = static_cast<uint32_t>(sqlite3_column_int64(statement, 0));
    const uint64_t setcode = static_cast<uint64_t>(sqlite3_column_int64(statement, 1));
    if (setcode != 0) {
      auto* codes = new uint16_t[5]{};
      for (size_t i = 0; i < 4; ++i) codes[i] = static_cast<uint16_t>((setcode >> (i * 16)) & 0xffffu);
      data->setcodes = codes;
    }
    data->type = static_cast<uint32_t>(sqlite3_column_int64(statement, 2));
    const uint32_t raw_level = static_cast<uint32_t>(sqlite3_column_int64(statement, 3));
    const int32_t raw_defense = sqlite3_column_int(statement, 7);
    constexpr uint32_t TYPE_LINK_FLAG = 0x04000000u;

    // YGOPro CDB encoding: bits 0-7 = level/rank/link rating,
    // bits 16-23 = right Pendulum scale, bits 24-31 = left scale.
    data->level = raw_level & 0xFFu;
    data->lscale = (raw_level >> 24) & 0xFFu;
    data->rscale = (raw_level >> 16) & 0xFFu;
    data->attribute = static_cast<uint32_t>(sqlite3_column_int64(statement, 4));
    data->race = static_cast<uint64_t>(sqlite3_column_int64(statement, 5));
    data->attack = sqlite3_column_int(statement, 6);
    // In a standard CDB, Link arrows are encoded in `def`. The OCG API keeps
    // defense and link markers as separate properties.
    const bool is_link = (data->type & TYPE_LINK_FLAG) != 0;
    data->defense = is_link ? 0 : raw_defense;
    data->link_marker = is_link ? static_cast<uint32_t>(raw_defense) : 0u;
  }
  sqlite3_finalize(statement);
}

static void CardReaderDone(void*, OCG_CardData* data) {
  if (data && data->setcodes) {
    delete[] data->setcodes;
    data->setcodes = nullptr;
  }
}

static bool IsInside(const fs::path& root, const fs::path& candidate) {
  auto root_it = root.begin();
  auto candidate_it = candidate.begin();
  for (; root_it != root.end() && candidate_it != candidate.end(); ++root_it, ++candidate_it) {
    if (*root_it != *candidate_it) return false;
  }
  return root_it == root.end();
}

static bool IsCardScriptName(const fs::path& path) {
  const std::string filename = path.filename().string();
  if (filename.size() < 6 || filename[0] != 'c' || path.extension() != ".lua") return false;
  for (size_t i = 1; i + 4 < filename.size(); ++i) {
    if (filename[i] < '0' || filename[i] > '9') return false;
  }
  return true;
}

static bool ResolveScriptPath(EngineContext* context, const char* name, fs::path& output) {
  if (!context || !name || !*name) return false;
  fs::path requested(name);
  if (requested.empty() || requested.is_absolute()) return false;
  for (const auto& component : requested) if (component == "..") return false;
  if (requested.extension().empty()) requested += ".lua";

  std::error_code error;
  const fs::path root = fs::weakly_canonical(context->script_dir, error);
  if (error) return false;

  std::vector<fs::path> candidates;
  // ProjectIgnis/CardScripts stores shared libraries at repository root and
  // canonical card scripts one directory below it (official, unofficial,
  // pre-release, goat, rush, skill, etc.). The default official CDB must
  // prefer the official folder when a passcode exists in more than one set.
  if (IsCardScriptName(requested)) {
    for (const char* folder : {"official", "pre-release", "unofficial", "pre-errata", "goat", "rush", "skill"}) {
      candidates.emplace_back(root / folder / requested);
    }
  }
  candidates.emplace_back(root / requested);
  // Shared helpers can also live in a format folder (e.g. unofficial/proc_unofficial.lua).
  // Preserve root priority for helpers and the existing official-card priority.
  if (!IsCardScriptName(requested) && !requested.has_parent_path()) {
    for (const char* folder : {"official", "pre-release", "unofficial", "pre-errata", "goat", "rush", "skill"}) {
      candidates.emplace_back(root / folder / requested);
    }
  }

  for (const auto& candidate : candidates) {
    const fs::path resolved = fs::weakly_canonical(candidate, error);
    if (error) { error.clear(); continue; }
    if (!IsInside(root, resolved) || !fs::is_regular_file(resolved, error) || error) {
      error.clear();
      continue;
    }
    output = resolved;
    return true;
  }
  return false;
}

static int LoadResolvedScript(EngineContext* context, OCG_Duel duel, const char* name, const fs::path& script_path) {
  std::ifstream file(script_path, std::ios::binary);
  if (!file) {
    context->last_script_error = std::string("Não foi possível ler o script: ") + script_path.string();
    return 0;
  }
  std::string source((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
  if (source.empty()) {
    context->last_script_error = std::string("Script Lua vazio: ") + script_path.string();
    return 0;
  }
  const int loaded = OCG_LoadScript(duel, source.data(), static_cast<uint32_t>(source.size()), name);
  if (loaded > 0) {
    ++context->scripts_loaded;
  } else {
    context->last_script_error = std::string("Erro Lua ao carregar: ") + script_path.string();
  }
  return loaded;
}

static int LoadScriptFile(EngineContext* context, OCG_Duel duel, const char* name) {
  fs::path script_path;
  if (!ResolveScriptPath(context, name, script_path)) {
    if (context) context->last_script_error = std::string("Script Lua não encontrado: ") + (name ? name : "<null>");
    return 0;
  }
  return LoadResolvedScript(context, duel, name, script_path);
}

static bool ScriptRequiredForCard(EngineContext* context, const char* name) {
  if (!context || !context->database || !name) return false;
  const std::string filename(name);
  if (filename.size() < 6 || filename.front() != 'c' || filename.substr(filename.size() - 4) != ".lua") return false;
  const std::string digits = filename.substr(1, filename.size() - 5);
  if (digits.empty() || digits.find_first_not_of("0123456789") != std::string::npos) return false;
  char* end = nullptr;
  const unsigned long code = std::strtoul(digits.c_str(), &end, 10);
  if (!end || *end != '\0' || code == 0 || code > UINT32_MAX) return false;
  if ((code >= 419 && code <= 422) || code == 151000000) return false;

  sqlite3_stmt* statement = nullptr;
  // Match interpreter::register_card in the pinned core: only an alias
  // within nine codes selects the alias's Lua class. Distant aliases
  // denote name equivalence (e.g. Harpie Lady 1/2/3), not shared scripts.
  // Consider only rows whose actual script code matches this request.
  // If the CDB cannot explain it, fail closed.
  if (sqlite3_prepare_v2(context->database, "SELECT id, alias, type FROM datas WHERE id = ? OR alias = ?", -1, &statement, nullptr) != SQLITE_OK) return true;
  sqlite3_bind_int64(statement, 1, static_cast<sqlite3_int64>(code));
  sqlite3_bind_int64(statement, 2, static_cast<sqlite3_int64>(code));
  bool found = false;
  bool required = false;
  constexpr uint32_t kTypeNormal = 0x10u;
  constexpr uint32_t kTypePendulum = 0x1000000u;
  int step;
  while ((step = sqlite3_step(statement)) == SQLITE_ROW) {
    const int64_t id = sqlite3_column_int64(statement, 0);
    const int64_t alias = sqlite3_column_int64(statement, 1);
    const int64_t script_code = alias && alias < id + 10 && id < alias + 10 ? alias : id;
    if (script_code != static_cast<int64_t>(code)) continue;
    found = true;
    const uint32_t type = static_cast<uint32_t>(sqlite3_column_int64(statement, 2));
    if ((type & kTypeNormal) == 0 || (type & kTypePendulum) != 0) {
      required = true;
      break;
    }
  }
  sqlite3_finalize(statement);
  return !found || required || step != SQLITE_DONE;
}

static int ScriptReader(void* payload, OCG_Duel duel, const char* name) {
  auto* context = static_cast<EngineContext*>(payload);
  fs::path script_path;
  if (!ResolveScriptPath(context, name, script_path)) {
    // Plain non-Pendulum Normal Monsters legitimately have no c<ID>.lua file.
    if (IsCardScriptName(name) && !ScriptRequiredForCard(context, name)) return 0;
    if (context) context->last_script_error = std::string("Script obrigatório ausente: ") + (name ? name : "<null>");
    return 0;
  }
  // If a script exists but fails to execute, do not silently ignore it even
  // when the database row describes a Normal Monster.
  return LoadResolvedScript(context, duel, name, script_path);
}

static void EngineLog(void* payload, const char* message, int type) {
  auto* context = static_cast<EngineContext*>(payload);
  if (context && type == OCG_LOG_TYPE_ERROR && context->last_script_error.empty()) {
    context->last_script_error = std::string("Erro OCGCore/Lua: ") + (message ? message : "<sem detalhes>");
  }
}

static bool LoadRequiredGlobalScript(EngineContext* context, OCG_Duel duel, const char* name) {
  if (LoadScriptFile(context, duel, name) <= 0) return false;
  return true;
}

static napi_value InitEngine(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (argc != 2) { Throw(env, "init(databasePath, scriptDirectory) exige dois caminhos."); return nullptr; }
  std::string database_path, script_path;
  if (!ReadString(env, argv[0], database_path) || !ReadString(env, argv[1], script_path)) {
    Throw(env, "Caminhos inválidos para o OCGCore."); return nullptr;
  }
  if (g_context.database) { Throw(env, "OCGCore já foi inicializado neste processo."); return nullptr; }
  std::error_code path_error;
  const fs::path canonical_scripts = fs::canonical(fs::path(script_path), path_error);
  if (path_error || !fs::is_directory(canonical_scripts)) {
    Throw(env, "Diretório de scripts Lua inválido."); return nullptr;
  }
  if (!fs::is_regular_file(canonical_scripts / "constant.lua") ||
      !fs::is_regular_file(canonical_scripts / "utility.lua") ||
      !fs::is_directory(canonical_scripts / "official")) {
    Throw(env, "CardScripts incompleto: constant.lua, utility.lua e official/ são obrigatórios."); return nullptr;
  }
  if (sqlite3_open_v2(database_path.c_str(), &g_context.database, SQLITE_OPEN_READONLY | SQLITE_OPEN_FULLMUTEX, nullptr) != SQLITE_OK) {
    if (g_context.database) { sqlite3_close(g_context.database); g_context.database = nullptr; }
    Throw(env, "Não foi possível abrir a base .cdb em modo somente leitura."); return nullptr;
  }
  sqlite3_stmt* schema_check = nullptr;
  const char* required_columns = "SELECT id, alias, setcode, type, level, attribute, race, atk, def FROM datas LIMIT 0";
  if (sqlite3_prepare_v2(g_context.database, required_columns, -1, &schema_check, nullptr) != SQLITE_OK) {
    sqlite3_close(g_context.database);
    g_context.database = nullptr;
    Throw(env, "A CDB não possui o esquema datas compatível com OCGCore v11.0."); return nullptr;
  }
  sqlite3_finalize(schema_check);
  sqlite3_stmt* text_schema_check = nullptr;
  if (sqlite3_prepare_v2(g_context.database, "SELECT name, desc FROM texts LIMIT 0", -1, &text_schema_check, nullptr) != SQLITE_OK) {
    sqlite3_close(g_context.database);
    g_context.database = nullptr;
    Throw(env, "A CDB precisa conter a tabela texts com name e desc para o catálogo MetaDuel."); return nullptr;
  }
  sqlite3_finalize(text_schema_check);
  g_context.script_dir = canonical_scripts;
  g_context.scripts_loaded = 0;
  g_context.last_script_error.clear();
  g_context.card_count = 0;
  sqlite3_stmt* count_statement = nullptr;
  if (sqlite3_prepare_v2(g_context.database, "SELECT COUNT(*) FROM datas", -1, &count_statement, nullptr) == SQLITE_OK) {
    if (sqlite3_step(count_statement) == SQLITE_ROW) g_context.card_count = static_cast<uint64_t>(sqlite3_column_int64(count_statement, 0));
  }
  if (count_statement) sqlite3_finalize(count_statement);
  napi_value result;
  napi_get_boolean(env, true, &result);
  return result;
}

static napi_value BuildResult(napi_env env, int status, const void* message, uint32_t length) {
  if (length > 4 * 1024 * 1024) { Throw(env, "Mensagem do OCGCore excede o limite de 4 MB."); return nullptr; }
  const char* empty_message = "";
  if (length == 0) message = empty_message;
  napi_value result, status_value, buffer;
  napi_create_object(env, &result);
  napi_create_int32(env, status, &status_value);
  napi_set_named_property(env, result, "status", status_value);
  void* copied = nullptr;
  napi_create_buffer_copy(env, length, message, &copied, &buffer);
  napi_set_named_property(env, result, "message", buffer);
  return result;
}

static napi_value ProcessDuel(napi_env env, OCG_Duel duel) {
  // OCG_DuelProcess can return CONTINUE together with an output batch. The host
  // must keep advancing until the engine is awaiting a player response or ended.
  // Preserve every framed batch in order instead of stopping after the first one.
  constexpr size_t kMaxMessageBytes = 4u * 1024u * 1024u;
  constexpr size_t kMaxProcessSteps = 65536u;
  std::vector<uint8_t> combined;
  int status = OCG_DUEL_STATUS_CONTINUE;

  for (size_t step = 0; step < kMaxProcessSteps; ++step) {
    status = OCG_DuelProcess(duel);
    uint32_t length = 0;
    const auto* message = static_cast<const uint8_t*>(OCG_DuelGetMessage(duel, &length));
    if (length > kMaxMessageBytes || combined.size() > kMaxMessageBytes - length) {
      Throw(env, "Mensagens acumuladas do OCGCore excedem o limite de 4 MB.");
      return nullptr;
    }
    if (length > 0 && message) combined.insert(combined.end(), message, message + length);
    if (status != OCG_DUEL_STATUS_CONTINUE) {
      return BuildResult(env, status, combined.data(), static_cast<uint32_t>(combined.size()));
    }
  }

  Throw(env, "OCGCore excedeu o limite de passos sem aguardar uma resposta ou encerrar.");
  return nullptr;
}

static napi_value CreateDuel(napi_env env, napi_callback_info info) {
  size_t argc = 4;
  napi_value argv[4];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (!g_context.database) { Throw(env, "OCGCore não inicializado. Chame initialize() primeiro."); return nullptr; }
  g_context.last_script_error.clear();
  if (argc != 4) { Throw(env, "createDuel(mainA, extraA, mainB, extraB) exige quatro listas."); return nullptr; }
  std::vector<uint32_t> main_a, extra_a, main_b, extra_b;
  if (!ReadCardList(env, argv[0], main_a, 1, 60) || !ReadCardList(env, argv[1], extra_a, 0, 15) ||
      !ReadCardList(env, argv[2], main_b, 1, 60) || !ReadCardList(env, argv[3], extra_b, 0, 15)) {
    Throw(env, "Main Deck deve ter 1 a 60 cartas e Extra Deck de 0 a 15 cartas."); return nullptr;
  }
  for (const auto* deck : {&main_a, &extra_a, &main_b, &extra_b}) {
    for (const uint32_t code : *deck) {
      if (!CardExists(&g_context, code)) {
        Throw(env, "Uma carta do deck não existe na tabela datas da base .cdb configurada."); return nullptr;
      }
    }
  }

  OCG_DuelOptions options{};
  std::random_device random_device;
  std::mt19937_64 random_engine(random_device());
  for (auto& seed : options.seed) seed = random_engine();
  if (options.seed[0] == 0 && options.seed[1] == 0 && options.seed[2] == 0 && options.seed[3] == 0) options.seed[0] = 1;
  options.flags = 0;
  options.team1 = OCG_Player{8000, 5, 1};
  options.team2 = OCG_Player{8000, 5, 1};
  options.cardReader = CardReader;
  options.payload1 = &g_context;
  options.scriptReader = ScriptReader;
  options.payload2 = &g_context;
  options.logHandler = EngineLog;
  options.payload3 = &g_context;
  options.cardReaderDone = CardReaderDone;
  options.payload4 = &g_context;
  options.enableUnsafeLibraries = 0;

  OCG_Duel duel = nullptr;
  const int create_status = OCG_CreateDuel(&duel, &options);
  if (create_status != OCG_DUEL_CREATION_SUCCESS || !duel) {
    if (duel) OCG_DestroyDuel(duel);
    Throw(env, "OCG_CreateDuel falhou; confira a versão do core, Lua e callbacks."); return nullptr;
  }

  // ProjectIgnis ScriptChecker follows the same initialization contract:
  // load constant.lua and utility.lua before any c<ID>.lua card script.
  if (!LoadRequiredGlobalScript(&g_context, duel, "constant.lua") ||
      !LoadRequiredGlobalScript(&g_context, duel, "utility.lua")) {
    OCG_DestroyDuel(duel);
    const std::string error = g_context.last_script_error.empty()
      ? "Não foi possível carregar constant.lua/utility.lua."
      : g_context.last_script_error;
    Throw(env, error.c_str());
    return nullptr;
  }

  auto add_cards = [&](const std::vector<uint32_t>& deck, uint8_t team, uint32_t location) {
    for (uint32_t index = 0; index < deck.size(); ++index) {
      OCG_NewCardInfo card{};
      card.team = team;
      card.duelist = 0; // Uma pessoa por equipe; duelist=0 usa a zona normal.
      card.code = deck[index];
      card.con = team;
      card.loc = location;
      card.seq = index;
      card.pos = 0x08; // Cartas do deck ficam ocultas.
      OCG_DuelNewCard(duel, &card);
    }
  };
  add_cards(main_a, 0, 0x01);  // LOCATION_DECK
  add_cards(extra_a, 0, 0x40); // LOCATION_EXTRA
  add_cards(main_b, 1, 0x01);
  add_cards(extra_b, 1, 0x40);
  if (!g_context.last_script_error.empty()) {
    const std::string error = g_context.last_script_error;
    OCG_DestroyDuel(duel);
    Throw(env, error.c_str());
    return nullptr;
  }
  OCG_StartDuel(duel);

  napi_value initial = ProcessDuel(env, duel);
  if (!initial) { OCG_DestroyDuel(duel); return nullptr; }
  if (!g_context.last_script_error.empty()) {
    const std::string error = g_context.last_script_error;
    OCG_DestroyDuel(duel);
    Throw(env, error.c_str());
    return nullptr;
  }
  const std::string id = "ocg-" + std::to_string(g_next_id++);
  g_duels.emplace(id, DuelHandle{duel, &g_context});
  napi_value result, id_value;
  napi_create_object(env, &result);
  napi_create_string_utf8(env, id.c_str(), id.size(), &id_value);
  napi_set_named_property(env, result, "id", id_value);
  napi_set_named_property(env, result, "initial", initial);
  return result;
}

static napi_value Respond(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string id;
  if (argc != 2 || !ReadString(env, argv[0], id)) { Throw(env, "respond(duelId, Buffer) inválido."); return nullptr; }
  auto it = g_duels.find(id);
  if (it == g_duels.end()) { Throw(env, "Duelo não encontrado."); return nullptr; }
  bool is_buffer = false;
  napi_is_buffer(env, argv[1], &is_buffer);
  if (!is_buffer) { Throw(env, "Resposta deve ser um Buffer binário."); return nullptr; }
  void* data = nullptr;
  size_t length = 0;
  napi_get_buffer_info(env, argv[1], &data, &length);
  if (length == 0 || length > 1024) { Throw(env, "Tamanho de resposta inválido."); return nullptr; }
  g_context.last_script_error.clear();
  OCG_DuelSetResponse(it->second.duel, data, static_cast<uint32_t>(length));
  napi_value result = ProcessDuel(env, it->second.duel);
  if (!result || !g_context.last_script_error.empty()) {
    const std::string error = g_context.last_script_error;
    OCG_DestroyDuel(it->second.duel);
    g_duels.erase(it);
    if (result) Throw(env, error.c_str());
    return nullptr;
  }
  return result;
}

// Internal-only, synchronous snapshot. Query buffers are owned/reused by OCGCore;
// copy each before the next query. Never expose this object through Socket.IO.
static bool CopyQueryBuffer(napi_env env, const void* data, uint32_t length, napi_value* value) {
  if (!data || length == 0 || length > 4u * 1024u * 1024u ||
      napi_create_buffer_copy(env, length, data, nullptr, value) != napi_ok) {
    Throw(env, "Consulta OCGCore inválida ou excede o limite.");
    return false;
  }
  return true;
}

static napi_value QuerySnapshot(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string id;
  if (argc != 1 || !ReadString(env, argv[0], id)) { Throw(env, "querySnapshot(duelId) inválido."); return nullptr; }
  auto it = g_duels.find(id);
  if (it == g_duels.end()) { Throw(env, "Duelo OCGCore inexistente."); return nullptr; }
  auto duel = it->second.duel;
  constexpr uint32_t flags = QUERY_CODE | QUERY_POSITION | QUERY_TYPE | QUERY_LEVEL |
    QUERY_RANK | QUERY_ATTRIBUTE | QUERY_RACE | QUERY_ATTACK | QUERY_DEFENSE |
    QUERY_EQUIP_CARD | QUERY_OVERLAY_CARD | QUERY_COUNTERS | QUERY_LSCALE |
    QUERY_RSCALE | QUERY_LINK | QUERY_IS_HIDDEN;
  // No main-deck query. Zone arrays have a fixed server-owned order.
  constexpr uint32_t locations[] = {LOCATION_HAND, LOCATION_MZONE, LOCATION_SZONE,
    LOCATION_GRAVE, LOCATION_REMOVED, LOCATION_EXTRA};
  napi_value result, field, players;
  napi_create_object(env, &result);
  uint32_t length = 0;
  g_context.last_script_error.clear();
  const void* data = OCG_DuelQueryField(duel, &length);
  if (!CopyQueryBuffer(env, data, length, &field)) return nullptr;
  napi_set_named_property(env, result, "field", field);
  napi_create_array_with_length(env, 2, &players);
  for (uint8_t player = 0; player < 2; ++player) {
    napi_value zones;
    napi_create_array_with_length(env, 6, &zones);
    for (uint32_t i = 0; i < 6; ++i) {
      OCG_QueryInfo query{};
      query.con = player; query.loc = locations[i]; query.flags = flags;
      length = 0;
      data = OCG_DuelQueryLocation(duel, &length, &query);
      napi_value buffer;
      if (!CopyQueryBuffer(env, data, length, &buffer)) return nullptr;
      if (!g_context.last_script_error.empty()) {
        const std::string error = g_context.last_script_error;
        OCG_DestroyDuel(duel); g_duels.erase(it);
        Throw(env, error.c_str()); return nullptr;
      }
      napi_set_element(env, zones, i, buffer);
    }
    napi_set_element(env, players, player, zones);
  }
  napi_set_named_property(env, result, "players", players);
  return result;
}

static napi_value DestroyDuel(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string id;
  if (argc != 1 || !ReadString(env, argv[0], id)) { Throw(env, "destroyDuel(duelId) inválido."); return nullptr; }
  auto it = g_duels.find(id);
  if (it != g_duels.end()) {
    OCG_DestroyDuel(it->second.duel);
    g_duels.erase(it);
  }
  napi_value result;
  napi_get_undefined(env, &result);
  return result;
}

static napi_value Health(napi_env env, napi_callback_info) {
  int major = 0, minor = 0;
  OCG_GetVersion(&major, &minor);
  napi_value result, version, ready, card_count, scripts_loaded, last_error;
  napi_create_object(env, &result);
  const std::string text = std::to_string(major) + "." + std::to_string(minor);
  napi_create_string_utf8(env, text.c_str(), text.size(), &version);
  napi_get_boolean(env, g_context.database != nullptr, &ready);
  napi_create_bigint_uint64(env, g_context.card_count, &card_count);
  napi_create_bigint_uint64(env, g_context.scripts_loaded, &scripts_loaded);
  napi_create_string_utf8(env, g_context.last_script_error.c_str(), g_context.last_script_error.size(), &last_error);
  napi_set_named_property(env, result, "version", version);
  napi_set_named_property(env, result, "initialized", ready);
  napi_set_named_property(env, result, "cardCount", card_count);
  napi_set_named_property(env, result, "scriptsLoaded", scripts_loaded);
  napi_set_named_property(env, result, "lastScriptError", last_error);
  return result;
}

static void Finalize(void*) {
  for (auto& [id, handle] : g_duels) { (void)id; OCG_DestroyDuel(handle.duel); }
  g_duels.clear();
  if (g_context.database) { sqlite3_close(g_context.database); g_context.database = nullptr; }
}

NAPI_MODULE_INIT() {
  napi_property_descriptor properties[] = {
    {"initialize", nullptr, InitEngine, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"createDuel", nullptr, CreateDuel, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"respond", nullptr, Respond, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"querySnapshot", nullptr, QuerySnapshot, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"destroyDuel", nullptr, DestroyDuel, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"health", nullptr, Health, nullptr, nullptr, nullptr, napi_default, nullptr}
  };
  napi_define_properties(env, exports, sizeof(properties) / sizeof(properties[0]), properties);
  napi_add_env_cleanup_hook(env, Finalize, nullptr);
  return exports;
}
