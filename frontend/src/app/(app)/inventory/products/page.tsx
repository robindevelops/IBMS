import type { Metadata } from "next";
import { ProductsListView } from "@/features/inventory/products-list-view";

export const metadata: Metadata = { title: "Products" };

export default function Page() {
  return <ProductsListView />;
}
