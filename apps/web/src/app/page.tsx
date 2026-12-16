import { Benefits } from '../landing/benefits';
import { Faq } from '../landing/faq';
import { Footer } from '../landing/footer';
import { Header } from '../landing/header';
import { Hero } from '../landing/hero';
import { HowItWorks } from '../landing/how-it-works';
import { Pricing } from '../landing/pricing';
import { TryIt } from '../landing/try-it';

/** The landing page (decision 033): every button opens the trial on WhatsApp. */
export default function LandingPage() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <HowItWorks />
        <Benefits />
        <Pricing />
        <Faq />
        <TryIt />
      </main>
      <Footer />
    </>
  );
}
