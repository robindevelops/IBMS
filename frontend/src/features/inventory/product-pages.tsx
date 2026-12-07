"use client";

import { PageHeader } from "@/components/shared/page-header";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { ProductForm } from "./product-form";

export function NewProductView() {
  return (
    <>
      <PageHeader title="Add Product" breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Products", href: "/inventory/products" }, { label: "Add" }]} description="New stock item. Opening quantity is added afterwards through a purchase or a stock adjustment." />
      <ProductForm />
    </>
  );
}

export function EditProductView({ id }: { id: string }) {
  const { derived } = useData();
  const product = derived.productById.get(id);
  if (!product || product.kind !== "STOCK") return <RecordNotFound entity="Product" backHref="/inventory/products" backLabel="Back to products" />;
  return (
    <>
      <PageHeader
        title={`Edit ${product.name}`}
        breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Products", href: "/inventory/products" }, { label: product.sku, href: `/inventory/products/${product.id}` }, { label: "Edit" }]}
      />
      <ProductForm key={product.id} product={product} />
    </>
  );
}
