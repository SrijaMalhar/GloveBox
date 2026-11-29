import { Mitt } from '../../components/ui/Mitt';
import { GitHubMark, REPO_URL } from './icons';
import { scrollToSection } from './scroll';

const SECTIONS = [
  { id: 'how', label: 'How it works' },
  { id: 'proof', label: 'Proof' },
  { id: 'faq', label: 'FAQ' },
];

export function SiteHeader({ go }: { go: (r: string) => void }) {
  return (
    <header className="site-header">
      <div className="site-container site-header-inner">
        <a href="#/" className="site-brand" aria-label="Glovebox home">
          <Mitt size={26} title="Mitt" />
          <span>Glovebox</span>
        </a>
        <nav className="site-nav" aria-label="Sections">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" onClick={() => scrollToSection(s.id)}>
              {s.label}
            </button>
          ))}
          <a href={`${REPO_URL}/blob/main/SECURITY.md`}>Security model</a>
        </nav>
        <div className="site-header-actions">
          <a className="site-icon-link" href={REPO_URL} aria-label="Source code on GitHub">
            <GitHubMark size={18} />
          </a>
          <a
            className="btn btn-primary"
            href="#/inbox"
            onClick={(e) => {
              e.preventDefault();
              go('inbox');
            }}
          >
            Open the app
          </a>
        </div>
      </div>
    </header>
  );
}
