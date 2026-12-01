import { loadPublishedPage } from '@/lib/statistical-levels/published-data';
import { StatLevelsLab } from '@/components/statistical-levels/StatLevelsLab';
import { getRouteMetadata } from '@/lib/seo/site';

export const metadata = getRouteMetadata('/en/quantitative-analysis');

export default async function StatisticalLevelsPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { data, snapshot, publication } = await loadPublishedPage(await searchParams ?? {});
  return <StatLevelsLab key={snapshot.id} initial={data} snapshot={snapshot} locale="en" publication={publication} evaluatedAt={new Date().toISOString()} />;
}
