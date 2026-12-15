import { Link } from 'react-router';
import {
  LegalContactDisplay,
  LegalDocumentLayout,
  type LegalTocItem,
} from '@/features/legal/components/LegalDocumentLayout';
import { useLegalMeta } from '@/features/legal/services/legal.service';

const TOC: LegalTocItem[] = [
  { id: 'responsavel', label: '1. Identificação e vigência' },
  { id: 'aceite', label: '2. Cadastro e aceite' },
  { id: 'experiencia', label: '3. O funcionamento do jogo' },
  { id: 'condu', label: '4. Conduta e integridade' },
  { id: 'bens', label: '5. Apoio voluntário e itens virtuais' },
  { id: 'menores', label: '6. Crianças e adolescentes' },
  { id: 'conteudos', label: '7. Conteúdo e propriedade intelectual' },
  { id: 'servico', label: '8. Segurança, disponibilidade e sanções' },
  { id: 'alteracoes', label: '9. Atualizações e resolução de conflitos' },
  { id: 'contato', label: '10. Canal de contato' },
];

export default function TermsPage() {
  const { data: meta } = useLegalMeta();

  return (
    <LegalDocumentLayout
      title="Termos de Uso"
      lead="Condições de participação no MetaDuel, um fan game independente, gratuito para jogar e aberto ao apoio voluntário da comunidade."
      versionLabel="Versão 2 · Atualizado em 10 de dezembro de 2026"
      toc={TOC}
    >
      <section id="responsavel">
        <h2>1. Identificação e vigência</h2>
        <p>
          O serviço é disponibilizado por <strong>{meta?.operatorName}</strong>. Identificação
          complementar: <strong>{meta?.operatorDocument}</strong>. Contato:{' '}
          <strong>
            <LegalContactDisplay email={meta?.privacyContactEmail ?? null} />
          </strong>
          . Estes termos entram em vigor na data indicada acima para novos cadastros que os aceitem.
        </p>
        <p>
          O MetaDuel TCG Online é um fan game independente, criado por fãs e inspirado em Yu-Gi-Oh!,
          com finalidade de entretenimento e convivência da comunidade. Não é um produto oficial da
          Konami nem se apresenta como representante, parceiro ou projeto autorizado pelos titulares
          da franquia. A participação no jogo não exige doação, assinatura ou pagamento de entrada.
        </p>
      </section>

      <section id="aceite">
        <h2>2. Cadastro e aceite</h2>
        <p>
          Para criar uma conta, o jogador deve informar dados de cadastro verdadeiros, proteger suas
          credenciais e aceitar estes Termos após consultar a Política de Privacidade. O aviso de
          privacidade não substitui o consentimento específico quando uma finalidade exigir essa
          base legal.
        </p>
        <p>
          Contas anteriores à publicação destes termos não são tratadas automaticamente como tendo
          aceitado esta versão.
        </p>
      </section>

      <section id="experiencia">
        <h2>3. O funcionamento do jogo</h2>
        <p>
          O MetaDuel oferece duelos, decks, coleção, rankings, clãs, chat, missões, torneios e loja
          virtual. Mecânicas, balanceamento, listas de cartas, recompensas e disponibilidade podem
          mudar por motivos técnicos, competitivos ou de segurança. Mudanças relevantes serão
          comunicadas de maneira razoável.
        </p>
      </section>

      <section id="condu">
        <h2>4. Conduta e integridade</h2>
        <p>
          As <Link to="/regras">Regras da Comunidade</Link> integram estas condições. É proibida a
          exploração de falhas, automação não autorizada, fraude, assédio, violação de privacidade
          ou qualquer uso ilícito da plataforma.
        </p>
      </section>

      <section id="bens">
        <h2>5. Apoio voluntário e itens virtuais</h2>
        <p>
          A proposta de financiamento do projeto é o apoio voluntário de usuários que desejam
          contribuir para sua manutenção, hospedagem, segurança e desenvolvimento. Doar é uma escolha
          livre: não há obrigação de contribuir, nem tratamento disciplinar desfavorável por não doar.
          Doações sem contrapartida são contribuições espontâneas, não investimentos e não geram
          participação societária, juros, lucros ou direito de decisão sobre o projeto.
        </p>
        <p>
          Quando uma contribuição ou recarga via Mercado Pago oferecer uma quantidade definida de
          Diamantes ou outro benefício digital em contrapartida, o valor, o benefício e as condições
          serão os informados antes da confirmação. Essas operações não são tratadas como meras
          doações sem contrapartida; aplicam-se os direitos legais pertinentes, inclusive quanto a
          informações, atendimento, cancelamentos e reembolsos quando cabíveis. Solicitações podem
          ser encaminhadas pelo canal de contato destes Termos.
        </p>
        <p>
          Moedas e itens do jogo são recursos digitais para uso na plataforma; não representam moeda
          de curso legal nem garantem direito a conversão em dinheiro. Compras ou aquisições devem
          respeitar as informações apresentadas antes da confirmação e os direitos obrigatórios do
          consumidor. Não se promete continuidade ilimitada, valorização ou revenda fora das regras
          do serviço.
        </p>
        <p>
          Pacotes com resultados aleatórios requerem informação clara sobre seu funcionamento e
          salvaguardas legais. Crianças e adolescentes não devem ter acesso à aquisição paga de
          recompensas aleatórias. A oferta dessas funcionalidades deve respeitar as restrições
          legais aplicáveis, inclusive à classificação indicativa e à aferição de idade.
        </p>
      </section>

      <section id="menores">
        <h2>6. Crianças e adolescentes</h2>
        <p>
          O acesso de menores deve obedecer à legislação brasileira, às exigências de segurança e,
          quando aplicável, à supervisão responsável. A proteção do melhor interesse de crianças e
          adolescentes orienta as decisões da plataforma. Algumas funcionalidades, sobretudo chats e
          compras aleatórias, exigem controles técnicos específicos antes de sua disponibilização a
          menores.
        </p>
      </section>

      <section id="conteudos">
        <h2>7. Conteúdo e propriedade intelectual</h2>
        <p>
          Nomes, artes e elementos de cartas podem pertencer a seus respectivos titulares. O usuário
          não recebe titularidade sobre esses materiais e não deve redistribuí-los de modo não
          autorizado. A exibição de conteúdo de terceiros não implica patrocínio, afiliação ou
          licença oficial declarada pelo MetaDuel. Yu-Gi-Oh!, suas marcas, personagens, ilustrações
          e demais materiais protegidos pertencem aos respectivos titulares. A condição de fan game,
          a gratuidade do acesso e a existência de contribuições voluntárias não substituem as
          autorizações de propriedade intelectual eventualmente necessárias. Solicitações de titulares
          de direitos podem ser encaminhadas ao canal de contato abaixo para avaliação.
        </p>
      </section>

      <section id="servico">
        <h2>8. Segurança, disponibilidade e sanções</h2>
        <p>
          O serviço pode passar por manutenção ou sofrer indisponibilidades. Fraudes, violações e
          riscos de segurança podem resultar em medidas proporcionais de moderação, ressalvados os
          direitos previstos na legislação brasileira. A responsabilidade legal do prestador não é
          excluída por estes termos.
        </p>
      </section>

      <section id="alteracoes">
        <h2>9. Atualizações e resolução de conflitos</h2>
        <p>
          Versões posteriores dos Termos serão publicadas com a data de alteração. Alterações
          relevantes terão comunicação apropriada e poderão exigir novo aceite. Direitos legais do
          consumidor, de proteção de dados e de acesso à Justiça permanecem preservados.
        </p>
      </section>

      <section id="contato">
        <h2>10. Canal de contato</h2>
        <p>
          Questões relacionadas a contas, moderação, apoio voluntário, pagamentos ou direitos dos titulares podem ser
          encaminhadas ao operador pelo contato:{' '}
          <strong>
            <LegalContactDisplay email={meta?.privacyContactEmail ?? null} />
          </strong>
          .
        </p>
      </section>
    </LegalDocumentLayout>
  );
}
