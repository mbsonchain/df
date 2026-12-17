import {aboutSections, aboutSocialLinks} from '~/content/about';
import {FormalText} from '~/components/FormalText';

export {pageMeta as meta} from '~/lib/public-pages';

function Mission({body}: {body: string}) {
  // Some browsers stop balancing centered text after six lines.
  const closing = body.split(' ').slice(-5).join(' ');
  return <><FormalText>{body.slice(0, -closing.length)}</FormalText><span className="mission-ending"><FormalText>{closing}</FormalText></span></>;
}

export default function About() {
  return <article className="about-page">
    <h1 className="sr-only">About</h1>
    {aboutSections.map(section => <section className="about-section" key={section.id} id={section.id} aria-labelledby={`about-heading-${section.id}`} tabIndex={-1}>
      <h2 id={`about-heading-${section.id}`}><FormalText>{section.title}</FormalText></h2>
      <p>{section.id === 'formal' ? <Mission body={section.body}/> : <FormalText>{section.body}</FormalText>}</p>
    </section>)}
    <footer className="about-colophon">
      <nav aria-label="Social links">{aboutSocialLinks.map(link => <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>)}</nav>
      <p>© {new Date().getUTCFullYear()} <FormalText>FORMAL</FormalText></p>
    </footer>
  </article>;
}
