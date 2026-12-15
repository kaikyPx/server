'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchCardsByIdsResilient, fetchCardsByIdsWithLanguageFallback, fetchCardsBySet, mergePortugueseTextWithCanonicalNames } = require('../src/services/ygoprodeck.service');

function mockResponse(status, payload) {
  return {
    status,
    ok: status >= 200 && status < 300,
    async json() { return payload; }
  };
}

function rawCard(id, name = `Card ${id}`) {
  return { id, name, type: 'Normal Monster', desc: 'Test card', card_images: [] };
}

test('a importação por IDs recupera as cartas válidas quando um ID gera HTTP 400', async () => {
  const invalidId = 99999999;
  const requested = [];
  const fetchMock = async url => {
    const parsed = new URL(url);
    const ids = parsed.searchParams.get('id').split(',').map(Number);
    assert.equal(parsed.searchParams.get('language'), 'pt', 'as consultas por ID devem usar o texto português da API');
    requested.push(ids);
    if (ids.includes(invalidId)) return mockResponse(400, { error: `No card matching id ${invalidId} was found` });
    return mockResponse(200, { data: ids.map(id => rawCard(id)) });
  };

  const result = await fetchCardsByIdsResilient([101, 202, invalidId, 303], fetchMock);
  assert.deepEqual(result.cards.map(card => card.id).sort((a, b) => a - b), [101, 202, 303]);
  assert.deepEqual(result.invalidIds.map(item => item.id), [invalidId]);
  assert.ok(requested.length > 1, 'o lote deve ser dividido para isolar o ID inválido');
});

test('erros transitórios da API não são confundidos com IDs inválidos', async () => {
  const fetchMock = async () => mockResponse(503, { error: 'Service unavailable' });
  await assert.rejects(
    fetchCardsByIdsResilient([101, 202], fetchMock),
    error => error.status === 502 && /HTTP 503/.test(error.message) && /Service unavailable/.test(error.message)
  );
});
test('a consulta à API preserva o zero inicial de passcodes com oito dígitos', async () => {
  let requestedIds = '';
  const fetchMock = async url => {
    requestedIds = new URL(url).searchParams.get('id');
    return mockResponse(200, { data: [rawCard(4849037, 'Performance of Sword'), rawCard(43417563, 'Commencement Dance')] });
  };
  const result = await fetchCardsByIdsResilient([4849037, 43417563], fetchMock);
  assert.equal(requestedIds, '04849037,43417563');
  assert.deepEqual(result.cards.map(card => card.id), [4849037, 43417563]);
  assert.deepEqual(result.invalidIds, []);
});



test('a sincronização por conjunto consulta explicitamente a versão portuguesa da API', async () => {
  let requestedUrl = '';
  const fetchMock = async url => {
    requestedUrl = String(url);
    return mockResponse(200, { data: [{
      id: 59197169,
      name: 'Yami',
      type: 'Spell Card',
      desc: 'Texto da carta em português.',
      card_images: [],
      card_sets: [{ set_name: 'Starter Deck: Yugi', set_code: 'SDY-041', set_rarity: 'Common' }]
    }] });
  };
  const cards = await fetchCardsBySet('Starter Deck: Yugi', 'pt', fetchMock);
  const url = new URL(requestedUrl);
  assert.equal(url.searchParams.get('cardset'), 'Starter Deck: Yugi');
  assert.equal(url.searchParams.get('language'), 'pt');
  assert.equal(cards[0].description, 'Texto da carta em português.');
});

test('a sincronização mantém nomes canônicos e persiste descrição em português', () => {
  const ptCards = [{ id: 1, name: 'Mago Negro', description: 'Texto de efeito em português.', type: 'Normal Monster' }];
  const englishCards = [{ id: 1, name: 'Dark Magician', description: 'English text.', type: 'Normal Monster' }];
  const merged = mergePortugueseTextWithCanonicalNames(ptCards, englishCards);
  assert.equal(merged[0].name, 'Dark Magician');
  assert.equal(merged[0].description, 'Texto de efeito em português.');
});


test('a importação por passcode recupera em inglês os registros ausentes na API portuguesa', async () => {
  const requests = [];
  const fetchMock = async url => {
    const parsed = new URL(url);
    const language = parsed.searchParams.get('language');
    const ids = parsed.searchParams.get('id').split(',').map(Number);
    requests.push({ language, ids });
    if (language === 'pt') {
      // Simula a API localizada retornando apenas parte do catálogo do set.
      return mockResponse(200, { data: [rawCard(101, 'Carta PT')] });
    }
    return mockResponse(200, { data: [rawCard(202, 'Card EN')] });
  };

  const result = await fetchCardsByIdsWithLanguageFallback([101, 202], fetchMock);
  assert.deepEqual(requests, [
    { language: 'pt', ids: [101, 202] },
    { language: null, ids: [202] }
  ]);
  assert.deepEqual(result.cards.map(card => card.id).sort((a, b) => a - b), [101, 202]);
  assert.deepEqual(result.fallbackCards.map(card => card.id), [202]);
  assert.deepEqual(result.invalidIds, []);
});

test('a importação por passcode preserva texto PT e retorna aviso apenas para IDs ausentes nos dois idiomas', async () => {
  const fetchMock = async url => {
    const parsed = new URL(url);
    const language = parsed.searchParams.get('language');
    const ids = parsed.searchParams.get('id').split(',').map(Number);
    if (language === 'pt') return mockResponse(200, { data: [rawCard(101, 'Carta PT')] });
    return mockResponse(400, { error: 'No card found' });
  };
  const result = await fetchCardsByIdsWithLanguageFallback([101, 202], fetchMock);
  assert.equal(result.cards[0].name, 'Carta PT');
  assert.deepEqual(result.invalidIds.map(item => item.id), [202]);
});
