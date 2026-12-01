import type { ChallengeCategory } from './socket'
import { categoryShapePaths } from './challengeShapes'

export function CategorySymbol({ category }: { category: ChallengeCategory }) {
  return <svg className="category-symbol" viewBox="-.6 -.6 1.2 1.2" aria-hidden="true">
    <path d={categoryShapePaths[category.shape]} fill={category.color} />
  </svg>
}

export default function ChallengeCategories({ categories, hasCurse = false }: {
  categories: ChallengeCategory[]; hasCurse?: boolean
}) {
  if (!categories.length && !hasCurse) return null
  return <details className="category-legend">
    <summary>Llegenda</summary>
    <ul>{categories.map(category => <li key={category.id}>
      <CategorySymbol category={category} />
      <div><strong>{category.name}</strong>{category.description && <p>{category.description}</p>}</div>
    </li>)}
      {hasCurse && <li>
        <span className="category-symbol curse-symbol" aria-hidden="true">☠</span>
        <div><strong>Maledicció</strong><p>En caure-hi reps la maledicció si ningú la té. Qui la porta la passa capturant un rival.</p></div>
      </li>}
    </ul>
  </details>
}
