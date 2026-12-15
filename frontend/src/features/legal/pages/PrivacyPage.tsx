import {
  LegalContactDisplay,
  LegalDocumentLayout,
  type LegalTocItem,
} from '@/features/legal/components/LegalDocumentLayout';
import { useLegalMeta } from '@/features/legal/services/legal.service';

const TOC: LegalTocItem[] = [
  { id: 'operador', label: '1. Quem trata os dados' },
  { id: 'dados', label: '2. Dados coletados e gerados' },
  { id: 'finalidades', label: '3. Para que os dados são usados' },
  { id: 'publicos', label: '4. O que outros jogadores podem ver' },
  { id: 'tecnologias', label: '5. Cookies, armazenamento e terceiros' },
  { id: 'compartilhar', label: '6. Compartilhamento e proteção' },
  { id: 'conservacao', label: '7. Conservação, exclusão e solicitação' },
  { id: 'direitos', label: '8. Seus direitos pela LGPD' },
  { id: 'menores', label: '9. Crianças e adolescentes' },
  { id: 'mudancas', label: '10. Alterações da Política' },
  { id: 'contato', label: '11. Fale sobre privacidade' },
];

export default function PrivacyPage() {
  const { data: meta } = useLegalMeta();

  return (
    <LegalDocumentLayout
      title="Política de Privacidade"
      lead="Explicamos as categorias de dados utilizadas, suas finalidades, possíveis compartilhamentos e seus direitos."
      versionLabel="Versão 2 · Atualizado em 10 de dezembro de 2026"
      toc={TOC}
    >
      <section id="operador">
        <h2>1. Quem trata os dados</h2>
        <p>
          Responsável pelo tratamento: <strong>{meta?.operatorName}</strong>. Identificação
          complementar: <strong>{meta?.operatorDocument}</strong>. Canal para dúvidas e solicitações
          relacionadas a dados pessoais:{' '}
          <strong>
            <LegalContactDisplay email={meta?.privacyContactEmail ?? null} />
          </strong>
          .
        </p>
        <p>
          O MetaDuel é um fan game independente, gratuito para jogar, inspirado em Yu-Gi-Oh! e
          mantido com apoio voluntário da comunidade. Não é um serviço oficial da Konami. O operador
          indicado acima é responsável pelo tratamento de dados sob seu controle, inclusive quando
          o usuário decide apoiar financeiramente o projeto.
        </p>
      </section>

      <section id="dados">
        <h2>2. Dados coletados e gerados</h2>
        <ul>
          <li>
            <strong>Conta:</strong> nome de usuário, endereço de e-mail, hash da senha, imagem de
            perfil quando enviada, datas de cadastro e registros de segurança da conta.
          </li>
          <li>
            <strong>Atividade no jogo:</strong> decks, cartas, inventário, moedas virtuais,
            recompensas, resultados de duelo, rating, torneios e histórico relevante para
            integridade do jogo.
          </li>
          <li>
            <strong>Recursos sociais:</strong> conteúdo enviado ao chat, associação a clãs, nomes,
            fotos e informações tornadas públicas em perfis e rankings.
          </li>
          <li>
            <strong>Informações técnicas:</strong> cookies de autenticação e dados técnicos
            necessários à conexão, prevenção de abuso, administração e diagnóstico, quando
            registrados pelo serviço e infraestrutura.
          </li>
          <li>
            <strong>Apoio voluntário e pagamentos:</strong> identificador da conta, referência do
            pedido, valor, quantidade de Diamantes quando aplicável, identificadores e situação da
            transação, datas e registros de verificação, crédito, estorno e auditoria. No Pix
            direto, o CPF informado e o e-mail da conta são enviados ao Mercado Pago para gerar o
            pagamento. O fluxo de Pix não grava o CPF ou QR Code na tabela de pedidos do MetaDuel.
          </li>
        </ul>
        <p>Não compartilhe dados sensíveis no chat nem em campos públicos.</p>
      </section>

      <section id="finalidades">
        <h2>3. Para que os dados são usados</h2>
        <p>
          Para criar e proteger contas; autenticar o acesso; executar duelos e manter coleções;
          contabilizar recursos e recompensas; viabilizar rankings, chat e clãs; prevenir fraude e
          incidentes; atender solicitações; processar contribuições voluntárias e recargas, conferir
          pagamentos e créditos, prevenir fraudes financeiras e tratar estornos; e cumprir obrigações legais. O tratamento pode se apoiar
          na execução do serviço contratado, cumprimento de obrigação legal, legítimo interesse
          quando cabível, exercício regular de direitos ou consentimento específico conforme a
          finalidade.
        </p>
      </section>

      <section id="publicos">
        <h2>4. O que outros jogadores podem ver</h2>
        <p>
          Nome de duelista, avatar, classificação, resultados públicos, informações de clã e
          mensagens voluntariamente publicadas podem ser visíveis a outros usuários. E-mail
          cadastrado e senha não são publicados em perfis de jogador. Evite incluir dados pessoais
          em campos públicos.
        </p>
      </section>

      <section id="tecnologias">
        <h2>5. Cookies, armazenamento e serviços de terceiros</h2>
        <p>
          O site utiliza cookie de sessão para autenticação e pode conservar preferências no
          armazenamento do navegador para continuidade do acesso. O usuário pode encerrar a sessão e
          gerenciar os dados locais pelo navegador. Há carregamento de fontes Google Fonts e imagens
          de cartas da YGOPRODeck, o que pode envolver solicitações do navegador aos respectivos
          servidores; serviços de tradução de nomes e descrições de cartas podem receber textos
          públicos das cartas, não as credenciais dos jogadores.
        </p>
        <p>
          O Mercado Pago é o provedor integrado para pagamentos, quando habilitados. Ele recebe os
          dados necessários para processar a transação e prevenir fraude, e possui sua própria política
          de privacidade. Dados de cartão inseridos no checkout do provedor não são solicitados pelo
          formulário de cadastro do MetaDuel. A escolha de contribuir é voluntária e não é exigida
          para criar uma conta ou participar dos duelos.
        </p>
        <p>
          Provedores de infraestrutura e correio transacional podem tratar dados necessários à
          operação. Seus próprios avisos podem descrever tratamentos adicionais. Quando houver
          transferência internacional de dados, devem ser observados os requisitos da LGPD.
        </p>
      </section>

      <section id="compartilhar">
        <h2>6. Compartilhamento e proteção</h2>
        <p>
          Dados poderão ser tratados por fornecedores estritamente necessários à operação do serviço
          e compartilhados quando exigido por obrigação legal ou autoridade competente. O MetaDuel
          aplica controles de autenticação, limitações de acesso e medidas técnicas de proteção;
          contudo, nenhum serviço digital oferece risco zero.
        </p>
      </section>

      <section id="conservacao">
        <h2>7. Conservação, exclusão e solicitação</h2>
        <p>
          Os dados são mantidos conforme a necessidade de funcionamento do serviço, prevenção de
          abusos e cumprimento de obrigações legais ou exercício regular de direitos. Solicitações
          de exclusão e correção serão avaliadas pelo canal indicado, observados os prazos e
          hipóteses legais de retenção. Registros de pagamentos podem ser conservados para
          conciliação, auditoria, cumprimento de obrigações legais e defesa de direitos, mesmo após
          exclusão de uma conta, quando legalmente necessário. Esta versão não define um prazo
          numérico único para todas as categorias.
        </p>
      </section>

      <section id="direitos">
        <h2>8. Seus direitos pela LGPD</h2>
        <p>
          O titular pode solicitar confirmação e acesso aos dados, correção, informação sobre
          compartilhamento, anonimização/bloqueio/eliminação quando cabível, portabilidade quando
          regulamentada, revisão e informação sobre decisões automatizadas nos termos aplicáveis, e
          revogação de consentimento quando esta for a base utilizada. Pedidos poderão exigir
          confirmação da identidade para proteger a conta. O titular também pode peticionar perante
          a Autoridade Nacional de Proteção de Dados (ANPD), nos termos da legislação.
        </p>
      </section>

      <section id="menores">
        <h2>9. Crianças e adolescentes</h2>
        <p>
          O tratamento de dados de crianças e adolescentes deve observar seu melhor interesse e a
          legislação específica. Recursos sociais e compras de recompensas aleatórias exigem
          avaliação e medidas próprias de segurança e aferição de idade, quando exigidas. A
          existência desta Política não significa, por si, que tais controles técnicos já estejam
          implementados.
        </p>
      </section>

      <section id="mudancas">
        <h2>10. Alterações da Política</h2>
        <p>
          Mudanças relevantes neste aviso serão identificadas por nova versão e data, com
          comunicações adequadas quando necessárias. O aceite dos Termos no cadastro não representa
          consentimento genérico para todas as formas de tratamento.
        </p>
      </section>

      <section id="contato">
        <h2>11. Fale sobre privacidade</h2>
        <p>
          Envie suas perguntas ou solicitações ao contato de privacidade:{' '}
          <strong>
            <LegalContactDisplay email={meta?.privacyContactEmail ?? null} />
          </strong>
          .
        </p>
      </section>
    </LegalDocumentLayout>
  );
}
