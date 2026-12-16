import { SectionTitle } from './section-title';

const QUESTIONS = [
  {
    question: 'Il me faut un compte Pennylane ?',
    answer:
      'Oui, avec l’offre Essentiel ou au-dessus : c’est elle qui ouvre l’accès API dont Justin a besoin. Tu le connectes une fois, avec le lien que Justin t’envoie après ta première facture. Ton Pennylane passe par ton cabinet comptable ? Parles-en à ton comptable.',
  },
  {
    question: 'Mon token Pennylane est en sécurité ?',
    answer:
      'Il est chiffré chez nous et ne sert qu’à envoyer tes factures. Tu le colles sur notre site, jamais dans la conversation.',
  },
  {
    question: 'Justin s’est trompé, je fais comment ?',
    answer:
      'Annule, puis renvoie la photo avec une précision en légende, par exemple « fournisseur : ASF ».',
  },
  {
    question: 'Quels documents ?',
    answer:
      'Photos et PDF de factures et tickets, même avec plusieurs taux de TVA. Les avoirs ne sont pas encore pris en charge.',
  },
  {
    question: 'Et si je n’utilise pas WhatsApp ?',
    answer:
      'Justin fonctionne aussi sur Discord. L’essai, lui, démarre sur WhatsApp.',
  },
];

export function Faq() {
  return (
    <section
      id="questions"
      className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-22 sm:px-8"
    >
      <SectionTitle>Questions</SectionTitle>
      <div>
        {QUESTIONS.map(({ question, answer }) => (
          <div
            key={question}
            className="flex flex-col gap-2 border-t border-ink/10 py-5.5"
          >
            <h3 className="text-[1.1875rem] font-semibold">{question}</h3>
            <p className="leading-relaxed text-ink/80">{answer}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
