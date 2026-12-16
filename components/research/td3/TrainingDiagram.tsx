import s from "./edition.module.css";

export function TrainingDiagram({es}: {es:boolean}) {
  const alt = es
    ? "El actor recibe información del mercado y asigna cinco pesos. La memoria guarda la experiencia. Dos críticos objetivo valoran la acción siguiente. Su estimación menor entra en el objetivo de entrenamiento. El primer crítico guía las actualizaciones del actor."
    : "The actor receives market information and allocates five weights. A replay buffer stores experience. Two target critics value the next action. Their lower estimate enters the training target. The first critic guides actor updates.";
  return <figure className={s.architecture} id="td3-architecture">
    <svg viewBox="0 0 374 407" role="img" aria-labelledby="td3-architecture-title td3-architecture-desc">
      <title id="td3-architecture-title">{es ? "Cómo aprende TD3 a repartir la cartera" : "How TD3 learns to allocate the portfolio"}</title>
      <desc id="td3-architecture-desc">{alt}</desc>
      <defs><marker id="td3-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L8 4L0 8Z" fill="#46645b" /></marker></defs>

      <text className={s.flowLabel} x="10" y="21">{es ? "LA DECISIÓN SEMANAL" : "THE WEEKLY DECISION"}</text>
      <g className={s.flowArrows}>
        <path d="M113 61h17" /><path d="M240 61h18" />
        <path d="M311 85v17" /><path d="M187 156v27" />
        <path d="M187 237v9H92v14" /><path d="M187 246h95v14" />
        <path d="M92 310v15h95v10" /><path d="M282 310v15h-95" markerEnd="none" />
      </g>
      <g className={s.flowNodes}>
        <rect x="10" y="38" width="102" height="46" />
        <rect x="132" y="38" width="107" height="46" className={s.flowDark} />
        <rect x="261" y="38" width="103" height="46" />
        <rect x="10" y="105" width="354" height="50" />
        <rect x="10" y="185" width="354" height="51" />
        <rect x="10" y="262" width="165" height="47" /><rect x="199" y="262" width="165" height="47" />
        <rect x="10" y="338" width="354" height="59" className={s.flowDark} />
      </g>
      <g className={s.flowText} textAnchor="middle">
        <text x="61" y="57" aria-label={es ? "Información del mercado" : "Market information"}>
          <tspan x="61">{es ? "Información" : "Market"}</tspan>{" "}<tspan x="61" dy="17">{es ? "del mercado" : "information"}</tspan>
        </text><text x="185" y="66" fill="white">Actor</text>
        <text x="312" y="66">{es ? "5 pesos" : "5 weights"}</text>
        <text x="187" y="124">{es ? "Memoria de experiencias" : "Replay buffer"}</text>
        <text x="187" y="144" className={s.flowSmall}>{es ? "Estado, acción ejecutada, recompensa y nuevo estado" : "State, executed action, reward and next state"}</text>
        <text x="187" y="206">{es ? "Actor objetivo" : "Target actor"}</text>
        <text x="187" y="225" className={s.flowSmall}>{es ? "Propone y suaviza la siguiente asignación" : "Proposes and smooths the next allocation"}</text>
        <text x="92" y="282">{es ? "Crítico objetivo 1" : "Target critic 1"}</text>
        <text x="282" y="282">{es ? "Crítico objetivo 2" : "Target critic 2"}</text>
        <text x="92" y="301" className={s.flowSmall}>Q′₁</text><text x="282" y="301" className={s.flowSmall}>Q′₂</text>
        <text x="187" y="361" fill="white">{es ? "Se toma el menor de los dos valores" : "Take the lower of the two values"}</text>
        <text x="187" y="382" className={s.flowSmall} fill="white">{es ? "Con la recompensa, fija el objetivo de ambos críticos." : "Together with the reward, it sets both critics’ target."}</text>
      </g>
    </svg>
    <figcaption>{es ? "Durante el entrenamiento, los críticos aprenden de lotes de experiencias guardadas. El actor ajusta su política con la valoración del primer crítico cada dos actualizaciones de los críticos. En la prueba, el actor ya entrenado elige los pesos sin ruido de exploración." : "During training, the critics learn from batches of stored experience. The actor updates its policy using the first critic’s estimate every two critic updates. At test time the trained actor selects weights without exploration noise."}</figcaption>
  </figure>;
}
