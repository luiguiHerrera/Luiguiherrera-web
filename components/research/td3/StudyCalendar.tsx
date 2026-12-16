import { story } from "./story";
import s from "./edition.module.css";

const start = Date.parse("2015-01-09");
const week = 7 * 86400000;
const slots = 593;
const position = (date: string) => (Date.parse(date)-start)/week;
const folds = [
  ["2021-01-01","2022-01-07","2022-12-30"],
  ["2022-01-07","2023-01-06","2023-12-29"],
  ["2023-01-06","2024-01-05","2024-12-27"],
  ["2024-01-05","2025-01-03","2026-05-15"],
];
const pct = (value: number) => value / slots * 100 + "%";
const trainingStart = position("2015-04-03");

export function StudyCalendar({lang}: {lang: keyof typeof story}) {
  const c = story[lang], es = lang === "es";
  const train = es ? "Entrenamiento" : "Training", valid = es ? "Validación" : "Validation";
  const evaluationStart = position(folds[0][1]);
  return <figure className={s.timeline} id="td3-calendar">
    <figcaption>{c.timeline}</figcaption>
    <div className={s.calendar}><span>2015</span><span style={{left:pct(evaluationStart)}}>2022</span><span>2026</span></div>
    <div className={s.track}><span>{c.trend}</span><b>581–593 {c.weeks}</b></div>
    <div className={s.phaseBar} aria-hidden="true"><i className={s.past} style={{width:pct(evaluationStart)}}/><i className={s.test} style={{flex:1}}/></div>
    <div className={s.track}><span>{c.tests}</span><b>228 {c.weeks}</b></div>
    {folds.map(([val,test,end],i)=>{
      const testYear = test.slice(0,4);
      const text = (es ? "Ronda " : "Fold ") + (i+1) + " · " + testYear + (i===3 ? "–2026" : "");
      const desc = train + " 2015–" + (Number(val.slice(0,4))-1) + " · " + valid + " " + val.slice(0,4) + " · " + c.shared + " " + test + " – " + end;
      return <div key={test} className={s.foldTrack}>
        <span>{text}</span><div className={s.phaseBar} role="img" aria-label={desc} title={desc}>
          <i className={s.train} style={{marginLeft:pct(trainingStart),width:pct(position(val)-trainingStart)}}/>
          <i className={s.validate} style={{width:pct(position(test)-position(val))}}/>
          <i className={s.test} style={{width:pct(position(end)+1-position(test))}}/>
        </div>
      </div>;
    })}
    <div className={s.phaseKey}>{[[s.past,c.outside],[s.train,train],[s.validate,valid],[s.test,c.shared]].map(([cls,label])=><span key={cls}><i className={cls}/>{label}</span>)}</div>
    <div className={s.window}>
      <a href="#td3-bil-close" role="doc-noteref" aria-label={c.span + ". " + c.closeNoteLabel}>{c.span}<sup>*</sup></a>
    </div>
  </figure>;
}
