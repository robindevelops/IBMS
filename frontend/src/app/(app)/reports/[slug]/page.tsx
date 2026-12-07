import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { BUILT_REPORT_SLUGS, reportBySlug } from "@/features/reports/report-catalog";
import { ReportView } from "@/features/reports/report-views";

export function generateStaticParams() {
  return BUILT_REPORT_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/reports/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: reportBySlug(slug)?.title ?? "Report" };
}

export default function Page({ params }: PageProps<"/reports/[slug]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ slug }) => <ReportView slug={slug} />)}</Suspense>;
}
