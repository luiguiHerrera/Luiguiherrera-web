import { contextualCsv, type Cell, type ExportContext } from "@/lib/portfolio-fragility/export-csv";

export function downloadLocalCsv(filename:string, columns:readonly string[], rows:readonly (readonly Cell[])[],
  total:readonly Cell[]|undefined, context:ExportContext) {
  const file=contextualCsv(filename,columns,rows,total,context,new Date().toISOString());
  const url=URL.createObjectURL(new Blob([file.content],{type:"text/csv;charset=utf-8"}));
  const anchor=document.createElement("a");
  anchor.href=url;
  anchor.download=file.filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
