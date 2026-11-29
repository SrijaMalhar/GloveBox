import { useEffect, useRef, useState } from 'react';
import { Mitt } from '../../components/ui/Mitt';
import { GitHubMark, REPO_URL } from './icons';
import { scrollToSection } from './scroll';

const SECTIONS = [
  { id: 'product', label: 'Product' },
  { id: 'how', label: 'How it works' },
  { id: 'proof', label: 'Proof' },
  { id: 'security', label: 'Security' },
  { id: 'faq', label: 'FAQ' },
];

/** Which section the reader is in: the last one whose top has passed a line a third of the way down. */
function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const visible = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target.id, e.isIntersecting);
        setActive(ids.find((id) => visible.get(id)) ?? null);
      },
      { rootMargin: '-30% 0px -60% 0px' },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [ids]);
  return active;
}

export function SiteHeader({ go }: { go: (r: string) => void }) {
  const active = useActiveSection(SECTIONS.map((s) => s.id));
  const bar = useRef<HTMLSpanElement>(null);
  const [scrolled, setScrolled] = useState(false);

  // Reading progress, drawn with a transform so scrolling never triggers layout.
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      bar.current?.style.setProperty('transform', `scaleX(${p})`);
      setScrolled(window.scrollY > 8);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="site-container site-header-inner">
        <a href="#/" className="site-brand" aria-label="Glovebox home">
          <Mitt size={26} title="Mitt" />
          <span>Glovebox</span>
        </a>
        <nav className="site-nav" aria-label="Sections">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" className={active === s.id ? 'active' : ''} aria-current={active === s.id ? 'true' : undefined} onClick={() => scrollToSection(s.id)}>
              {s.label}
            </button>
          ))}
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
      <span className="site-progress" ref={bar} aria-hidden="true" />
    </header>
  );
}
