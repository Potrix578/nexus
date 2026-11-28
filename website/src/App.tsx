import { Download, Faq } from './components/Download';
import { Footer, Header } from './components/Chrome';
import { Hero } from './components/Hero';
import { FeatureTabs, HowItWorks, Principles } from './components/Sections';
import { useLatestRelease } from './lib/release';

export function App() {
  const release = useLatestRelease();
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero release={release} />
        <HowItWorks />
        <FeatureTabs />
        <Principles />
        <Download release={release} />
        <Faq release={release} />
      </main>
      <Footer />
    </>
  );
}
