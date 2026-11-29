import { PRODUCTS, priceId, type ProductKey } from "@/lib/products";
import { getProducts, pick } from "@/lib/sanity";
import { formatPLN, getPrice } from "@/lib/stripe";

/** Nazwa, opis (Sanity) i cena (Stripe) każdego produktu. */
export async function getCatalog() {
  const docs = await getProducts();
  const keys = Object.keys(PRODUCTS) as ProductKey[];
  const prices = await Promise.all(keys.map((k) => getPrice(priceId(k))));
  return Object.fromEntries(
    keys.map((k, i) => {
      const doc = docs.find((d) => d.key === k);
      return [
        k,
        { key: k, name: pick(doc?.name) ?? k, description: pick(doc?.description) ?? "", price: formatPLN(prices[i].amount) },
      ];
    }),
  ) as Record<ProductKey, { key: ProductKey; name: string; description: string; price: string }>;
}
