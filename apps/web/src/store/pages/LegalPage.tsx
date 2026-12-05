import type { ReactNode } from 'react';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import offer from '../../content/legal/offer.md?raw';
import privacy from '../../content/legal/privacy.md?raw';

const DOCS = { offer, privacy } as const;
export const LAWYER_MARK = 'ЗАПОЛНИТЬ ЮРИСТОМ';

/** Простой безопасный рендер: только # / ## / - / абзацы; любой HTML выводится как текст. */
export function renderLegal(src: string): ReactNode[] {
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { out.push(<ul key={`ul${out.length}`}>{list.map((t, i) => <li key={i}>{t}</li>)}</ul>); list = []; } };
  for (const block of src.replace(/\r/g, '').split(/\n{2,}/)) {
    for (const line of block.split('\n')) {
      const t = line.trim();
      if (!t) continue;
      if (t.startsWith('- ')) { list.push(t.slice(2)); continue; }
      flush();
      if (t.startsWith('## ')) out.push(<h2 key={out.length}>{t.slice(3)}</h2>);
      else if (t.startsWith('# ')) out.push(<h1 key={out.length}>{t.slice(2)}</h1>);
      else out.push(<p key={out.length}>{t}</p>);
    }
    flush();
  }
  return out;
}

export default function LegalPage({ doc }: { doc: keyof typeof DOCS }) {
  const src = DOCS[doc];
  return (
    <div className="page narrow">
      <Header variant="search" />
      <section className="section about legal">
        <p className="overline">SAM 777 / ДОКУМЕНТЫ</p>
        {src.includes(LAWYER_MARK) && (
          <p className="legal__draft" role="note">Черновик: документ не утверждён юристом. Отмеченные места нужно заполнить до приёма оплаты.</p>
        )}
        {renderLegal(src)}
      </section>
      <Footer />
    </div>
  );
}
