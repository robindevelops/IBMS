import type { Metadata } from "next";
import { NewProductView } from "@/features/inventory/product-pages";

export const metadata: Metadata = { title: "Add Product" };

export default function Page() {
  return <NewProductView />;
}
