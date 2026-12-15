import {
  LegalContactDisplay,
  LegalDocumentLayout,
  type LegalTocItem,
} from '@/features/legal/components/LegalDocumentLayout';
import { useLegalMeta } from '@/features/legal/services/legal.service';

const TOC: LegalTocItem[] = [
  { id: 'respeito', label: '1. Respeite os duelistas' },
  { id: 'jogo-limpo', label: '2. Jogo limpo' },
  { id: 'contas', label: '3. Contas e nomes' },
  { id: 'chat', label: '4. Chat e clãs' },
  { id: 'economia', label: '5. Economia do jogo' },
  { id: 'partidas', label: '6. Partidas e torneios' },
  { id: 'moderacao', label: '7. Moderação e medidas' },
  { id: 'denuncia', label: '8. Como comunicar problemas' },
];

export default function RulesPage() {
  const { data: meta } = useLegalMeta();

  return (
    <LegalDocumentLayout
      title="Regras da Comunidade"
      lead="Fan game independente criado por fãs de Yu-Gi-Oh!, com acesso gratuito e apoio voluntário. Respeito e jogo limpo valem para todos os duelistas."
      versionLabel="Versão 2 · Atualizado em 10 de dezembro de 2026"
      toc={TOC}
    >
      <section id="respeito">
        <h2>1. Respeite os duelistas</h2>
        <p>
          Trate outros jogadores com respeito. Não são permitidos insultos, ameaças, assédio,
          discriminação, perseguição, conteúdo sexual envolvendo menores, divulgação de dados
          pessoais de terceiros, spam ou mensagens que incentivem violência.
        </p>
      </section>

      <section id="jogo-limpo">
        <h2>2. Jogo limpo</h2>
        <p>
          É proibido usar bots, scripts, exploits, contas combinadas, partidas manipuladas, abuso de
          falhas, alterações não autorizadas no cliente ou qualquer meio de obter vantagem indevida.
          Não compartilhe credenciais nem finja ser outra pessoa.
        </p>
        <p>Ao encontrar uma falha, evite explorá-la e comunique o ocorrido pelo canal oficial.</p>
      </section>

      <section id="contas">
        <h2>3. Contas e nomes</h2>
        <p>
          Use um nome apropriado. Você é responsável pelo uso da sua conta e deve manter a senha
          protegida. Não publique informações privadas suas ou de terceiros em nomes, perfis, fotos,
          chats ou clãs.
        </p>
      </section>

      <section id="chat">
        <h2>4. Chat e clãs</h2>
        <p>
          É proibido divulgar links maliciosos, solicitar senhas, praticar fraude, fazer propaganda
          não autorizada ou usar canais sociais para constranger jogadores. Líderes de clã também
          devem respeitar essas regras; cargos não autorizam abusos.
        </p>
      </section>

      <section id="economia">
        <h2>5. Economia do jogo</h2>
        <p>
          Ouro, Diamantes, chips, cartas, cosméticos e recompensas são recursos do jogo. Não realize
          venda externa de contas, manipulação de rankings, transferência irregular de itens ou
          propostas de troca envolvendo dinheiro fora das funcionalidades autorizadas.
        </p>
        <p>
          Apoiar o MetaDuel por doação voluntária é opcional. Jogadores que não contribuem devem
          receber o mesmo respeito e estar sujeitos às mesmas regras de conduta e competição.
          Nenhum apoio financeiro autoriza fraude, manipulação de partidas, favorecimento indevido
          ou desrespeito às regras. Eventuais recargas com benefícios digitais seguem as condições
          informadas no pagamento e os Termos de Uso.
        </p>
        <p>
          Não solicite doações em nome do projeto sem autorização, não se passe pela equipe ou
          pelos titulares de Yu-Gi-Oh! e não divulgue links de pagamento falsos. O MetaDuel não é
          um jogo oficial da Konami. Utilize apenas os canais oficiais do próprio MetaDuel para
          apoiar o projeto ou comunicar dúvidas.
        </p>
      </section>

      <section id="partidas">
        <h2>6. Partidas e torneios</h2>
        <p>
          Respeite tempos de turno, regras dos decks, listas de cartas permitidas e regulamentos
          específicos dos torneios. Desistências e desconexões estão sujeitas às regras de partida
          exibidas no jogo. Erros técnicos deverão ser avaliados a partir dos registros disponíveis.
        </p>
      </section>

      <section id="moderacao">
        <h2>7. Moderação e medidas</h2>
        <p>
          Violações podem gerar aviso, ocultação de conteúdo, restrição de recursos sociais,
          suspensão ou encerramento da conta, conforme gravidade, reincidência e legislação
          aplicável. A aplicação de medidas deve considerar o contexto e permitir contestação pelo
          canal de suporte configurado.
        </p>
      </section>

      <section id="denuncia">
        <h2>8. Como comunicar problemas</h2>
        <p>
          Para relatar comportamento abusivo, falhas ou solicitar revisão, utilize o canal de
          suporte do operador:{' '}
          <strong>
            <LegalContactDisplay email={meta?.privacyContactEmail ?? null} />
          </strong>
          . Não envie senhas nem códigos de autenticação.
        </p>
      </section>
    </LegalDocumentLayout>
  );
}
