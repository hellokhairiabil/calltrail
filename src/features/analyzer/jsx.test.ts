import { describe, expect, it } from 'vitest';
import type { Graph } from '../graph/index.js';
import { analyzeFiles, outcomes } from './test-helpers.js';

const graphOf = (source: string): Graph => analyzeFiles({ 'a.tsx': source });
/** Every edge out of `Page`, as sorted `kind callee -> target`. */
const page = (source: string): string[] =>
  graphOf(source)
    .edges.filter((e) => e.from === 'a.tsx#Page')
    .map((e) => `${e.kind} ${e.callee} -> ${e.to ?? e.resolution}`)
    .sort();

describe('a component used as JSX', () => {
  it('is rendered by the component that uses it, once per tag', () => {
    expect(page('function Card(p: { children?: unknown }) { return null; }\nfunction Page() { return <Card><Card /></Card>; }')).toEqual([
      'render Card -> a.tsx#Card',
      'render Card -> a.tsx#Card',
    ]);
  });

  it('is recorded on the line of its tag', () => {
    const graph = graphOf('const Card = () => null;\nfunction Page() {\n  return (\n    <main>\n      <Card />\n    </main>\n  );\n}');
    expect(graph.edges).toMatchObject([{ from: 'a.tsx#Page', to: 'a.tsx#Card', kind: 'render', line: 5 }]);
  });

  it('is found across files, aliases and namespaces', () => {
    const graph = analyzeFiles({
      'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./*'] } } }),
      'ui/card.tsx': 'export default function Card() { return null; }\nexport const Title = () => null;',
      'ui/index.ts': "export { default as Card, Title } from './card';",
      'page.jsx': "import Fancy, * as card from './ui/card';\nimport { Card } from '@/ui';\nexport function Page() { return <><Card /><Fancy /><card.Title /></>; }",
    });
    expect(outcomes(graph, 'page.jsx#Page')).toEqual(['Card -> ui/card.tsx#Card', 'Fancy -> ui/card.tsx#Card', 'card.Title -> ui/card.tsx#Title']);
  });

  it('is not an HTML element, a custom element or a fragment', () => {
    expect(page('function Page() { return <><div><my-icon /></div><svg:rect /></>; }')).toEqual([]);
  });

  it('leads to the render method of a class component', () => {
    expect(page('class Panel { constructor() {} render() { return null; } }\nclass Empty {}\nfunction Page() { return <><Panel /><Empty /></>; }')).toEqual([
      'render Empty -> a.tsx#Empty',
      'render Panel -> a.tsx#Panel.render',
    ]);
  });

  it('is found as a part of another component', () => {
    expect(page('function Card() { return null; }\nfunction Header() { return null; }\nCard.Header = Header;\nfunction Page() { return <Card.Header />; }')).toEqual(['render Card.Header -> a.tsx#Header']);
  });

  it('is not guessed when a prop or a condition decides it', () => {
    expect(page('const A = () => null;\nconst B = () => null;\nfunction Page({ icon: Icon, big }: { icon: () => null; big: boolean }) { const Tag = big ? A : B; return <><Icon /><Tag /></>; }')).toEqual([
      'callback A -> a.tsx#A',
      'callback B -> a.tsx#B',
      'render Icon -> unresolved',
      'render Tag -> unresolved',
    ]);
  });
});

describe('a function given to a JSX attribute', () => {
  it('is passed by reference', () => {
    expect(page('function save() {}\nconst api = { drop() {} };\nfunction Page() { return <button onClick={save} onBlur={api.drop} title="save" />; }')).toEqual([
      'callback api.drop -> a.tsx#api.drop',
      'callback save -> a.tsx#save',
    ]);
  });

  it('is called when it is wrapped in an inline function', () => {
    expect(page('function save(n: number) {}\nfunction Page() { return <button onClick={() => save(1)} />; }')).toEqual(['call save -> a.tsx#save']);
  });
});
