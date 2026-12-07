import { LoadingState } from "@/components/shared/states";

/** Shown while a page's code loads. */
export default function Loading() {
  return <LoadingState rows={8} />;
}
