import Image from "next/image";
import { sources } from "./sources";
import s from "./edition.module.css";

export function TrainingBudget({es}: {es:boolean}) {
  const chart = "/research/td3/training-budget" + (es ? "" : "-en");
  return <section id="td3-training-budget" className={s.section} aria-labelledby="td3-budget-title">
    <div className={s.rail}>{es ? "Duración del entrenamiento" : "Training length"}</div>
    <div className={s.copy}>
      <h2 id="td3-budget-title">{es ? "¿Se quedó corto el entrenamiento de 60 episodios?" : "Were 60 training episodes enough?"}</h2>
      <p>{es ? "Un episodio era una pasada por las semanas de entrenamiento. Para comprobar si TD3 necesitaba más práctica, entrené cuatro candidatos durante 30, 60, 100 y 150 episodios. Repetí cada prueba con cinco semillas en cuatro tramos temporales. Las 320 trayectorias proceden de una sola historia de mercado." : "One episode was one pass through the training weeks. To see whether TD3 needed more practice, I trained four candidates for 30, 60, 100 and 150 episodes. I repeated each test with five seeds across four time windows. All 320 histories came from the same market record."}</p>
      <figure className={s.budgetFigure} id="td3-budget-chart" aria-labelledby="td3-budget-chart-title">
        <div className={s.budgetPanel}>
          <h3 id="td3-budget-chart-title">{es ? "Sharpe medio por número de episodios" : "Mean Sharpe by training budget"}</h3>
          <ul className={s.budgetKey}>
            <li><i aria-hidden="true" />{es ? "V3 · Efectivo al 0 %" : "V3 · Zero-yield cash"}</li>
            <li><i aria-hidden="true" />{es ? "V7 · Efectivo en BIL" : "V7 · Cash in BIL"}</li>
          </ul>
          <picture>
            <source media="(max-width: 520px)" srcSet={chart+"-mobile.png"} width={710} height={500}/>
            <Image src={chart+".png"} width={1480} height={570} unoptimized
              alt={es ? "Sharpe medio a los 30, 60, 100 y 150 episodios. V3 registra 0,906, 0,920, 0,810 y 0,708. V7 registra 0,615, 0,927, 0,888 y 0,711." : "Mean Sharpe at 30, 60, 100 and 150 episodes. V3 records 0.906, 0.920, 0.810 and 0.708. V7 records 0.615, 0.927, 0.888 and 0.711."} />
          </picture>
        </div>
        <figcaption>{es ? "V3 tenía un tope del 70 % por activo y V7, del 80 %. Cada punto promedia 20 valores de Sharpe, uno por semilla y tramo. Las etiquetas reproducen los puntos de la figura original, redondeados a tres decimales." : "V3 had a 70% asset cap and V7 an 80% cap. Each point averages 20 Sharpe values, one per seed and fold. Labels reproduce the original figure’s points, rounded to three decimal places."} <a className={s.thesisLink} href={sources.budgetFigure}>{es ? "Figura original (PDF)" : "Original figure (PDF)"}</a></figcaption>
      </figure>
      <p>{es ? "Tres de los cuatro candidatos alcanzaron su mejor Sharpe con 60 episodios. V5 sin indicadores de volatilidad y con efectivo al 0 % lo alcanzó con 30. En ninguno encontré una mejora material del Sharpe al pasar de 60 a 100 o 150. En varios casos cayó el Sharpe o aumentó la rotación de la cartera." : "Three of the four candidates had their best Sharpe at 60 episodes. V5 without volatility indicators and with zero-yield cash peaked at 30. None showed a material Sharpe gain when I extended training from 60 to 100 or 150 episodes. In several cases Sharpe fell or portfolio turnover rose."}</p>
      <p className={s.note}>{es ? "Fijé los umbrales de cambio frente a 60 episodios antes de la prueba. Fueron 0,10 puntos de Sharpe, 3 puntos porcentuales de drawdown máximo y un 25 % de variación relativa en la rotación. La conclusión se limita a estas cuatro configuraciones y a los presupuestos ensayados." : "I set the thresholds for change from 60 episodes before the test. They were 0.10 Sharpe points, 3 percentage points of maximum drawdown and a 25% relative change in turnover. The conclusion applies to these four configurations and the budgets tested."} <a href={sources.budget}>{es ? "Diagnóstico en el manuscrito" : "Diagnostic in the manuscript"}</a></p>
    </div>
  </section>;
}
