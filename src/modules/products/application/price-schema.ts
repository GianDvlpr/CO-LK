import { z } from "zod";
import { validPrice } from "../domain/customer-pricing";

const price = z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(validPrice, "Ingresa un precio positivo o cero con hasta cinco decimales.")).nullish();
export const productPriceFields = { wholesalePrice: price, semiWholesalePrice: price, retailPrice: price };
