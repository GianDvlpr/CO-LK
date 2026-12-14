import { z } from "zod";
import { componentMaterials, normalizeMaterialCode, productMaterials } from "../domain/product-material";

export const componentMaterialSchema = z.enum([...componentMaterials, "PVC"]).transform(normalizeMaterialCode);
export const productMaterialSchema = z.enum([...productMaterials, "PVC"]).transform(normalizeMaterialCode);
