import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { createWorkbook, validateWorkbook, workbookSpecs } from "@/modules/imports/application/workbook";

describe("import workbooks", () => {
  it("recupera las tarifas y tipos de planta del reporte de productos y acepta el formato anterior", async () => {
    const columns = workbookSpecs.products.sheets[0]!.columns;
    const row: Record<string, string | number> = {
      referencia_carga: "Modelo", codigo_matriz: "M001", nombre: "Suela", talla: "C40", color: "NEG", unidad: "PAR",
      material: "RB", precio_mayorista: 0, precio_semimayorista: 9.75, precio_minorista: 12, tipos_planta: "CASUAL; URBANO",
    };
    const bytes = await createWorkbook("products", { Productos: [columns.map((key) => row[key] ?? null)] }, { fileKind: "REPORT" });
    const report = await validateWorkbook("products", bytes as ArrayBuffer);
    expect(report.errors).toEqual([]);
    expect(report.data.Productos?.[0]?.values).toMatchObject({ material: "RB", precio_mayorista: "0", precio_semimayorista: "9.75", precio_minorista: "12", tipos_planta: "CASUAL; URBANO" });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet = workbook.getWorksheet("Productos")!;
    expect(sheet.getCell(2, columns.indexOf("material") + 1).dataValidation.formulae).toEqual(['"EXP,TR,PU,EVA,RB"']);
    sheet.spliceColumns(columns.indexOf("precio_mayorista") + 1, 8);
    const legacy = await validateWorkbook("products", await workbook.xlsx.writeBuffer() as ArrayBuffer);
    expect(legacy.errors).toEqual([]);
    expect(legacy.totalRows).toBe(1);
  });

  it("acepta el mismo color y talla con insertos distintos en Productos", async () => {
    const columns = workbookSpecs.products.sheets[0]!.columns;
    const row = (insert: string, name: string) => {
      const cells: Record<string, string> = {
        referencia_carga: "1056", codigo_matriz: "A1056T", nombre: "PLANTA CALZADO COD 1056",
        talla: "C39", color: "TOF", unidad: "PAR", inserto_variante: insert, nombre_variante: name,
      };
      return columns.map((key) => cells[key] ?? null);
    };
    const mar = row("MAR", "PLANTA CALZADO COD 1056 TOFFY/C INSERT/MAR");
    const tof = row("TOF", "PLANTA CALZADO COD 1056 TOFFY/B INSERT/TOF");
    const bytes = await createWorkbook("products", { Productos: [mar, tof] });
    const report = await validateWorkbook("products", bytes as ArrayBuffer);
    expect(report.errors).toEqual([]);
    expect(report.data.Productos.map(({ values }) => values.inserto_variante)).toEqual(["MAR", "TOF"]);

    const conflict = await createWorkbook("products", { Productos: [mar, row("mar", "Otro nombre")] });
    expect((await validateWorkbook("products", conflict as ArrayBuffer)).errors)
      .toContainEqual(expect.objectContaining({ code: "DUPLICATE_CONFLICT" }));
  });

  it("distingue las variantes con pulido de talón y acepta SKU previos sin la columna", async () => {
    const columns = workbookSpecs.products.sheets[0]!.columns;
    const row = (pulido: string, sku = "") => {
      const cells: Record<string, string> = {
        referencia_carga: "1776", codigo_matriz: "A1776T", nombre: "Planta 1776",
        talla: "C38", color: "TFH", unidad: "PAR", pulido_talon: pulido, sku,
      };
      return columns.map((key) => cells[key] ?? null);
    };
    const explicit = await createWorkbook("products", { Productos: [row("NO"), row("SI")] });
    expect((await validateWorkbook("products", explicit as ArrayBuffer)).errors).toEqual([]);
    const legacy = await createWorkbook("products", { Productos: [row("", "A1776T-TFH-C38"), row("", "A1776T-TFH-C38-PUL")] });
    expect((await validateWorkbook("products", legacy as ArrayBuffer)).errors).toEqual([]);
    const conflict = await createWorkbook("products", { Productos: [row("NO"), row("")] });
    expect((await validateWorkbook("products", conflict as ArrayBuffer)).errors)
      .toContainEqual(expect.objectContaining({ code: "DUPLICATE_CONFLICT" }));
  });

  it("genera una plantilla Excel válida con todas las hojas", async () => {
    const bytes = await createWorkbook("products");
    const result = await validateWorkbook("products", bytes as ArrayBuffer);

    expect(result.preview.map((sheet) => sheet.sheet)).toEqual(["Productos"]);
    expect(result.errors).toContainEqual(expect.objectContaining({ code: "EMPTY_FILE" }));
    expect(result.importMode).toBe("CREATE_UPDATE");
  });

  it("genera una sola hoja de datos por módulo", async () => {
    for (const importModule of ["purchases", "inventory", "inventory-formulas", "recipes", "products", "orders"] as const) {
      const bytes = await createWorkbook(importModule);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
      const dataSheets = workbook.worksheets.filter((sheet) => !["Instrucciones", "_Listas"].includes(sheet.name));
      expect(dataSheets).toHaveLength(1);
    }
  });

  it("incluye la columna de atención en la plantilla de Pedidos y acepta archivos sin ella", async () => {
    const bytes = await createWorkbook("orders");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet = workbook.getWorksheet("Pedidos")!;
    const columnIndex = workbookSpecs.orders.sheets[0]!.columns.indexOf("atencion") + 1;

    expect(sheet.getRow(1).values).toContain("Atención");
    expect(sheet.getCell(2, columnIndex).dataValidation.formulae).toEqual(['"STOCK,PRODUCCION"']);

    sheet.spliceColumns(columnIndex, 1);
    const legacy = await validateWorkbook("orders", await workbook.xlsx.writeBuffer() as ArrayBuffer);
    expect(legacy.errors.filter((error) => error.code === "MISSING_HEADER")).toEqual([]);
  });

  it("formatea el precio unitario de Pedidos con cinco decimales", async () => {
    const bytes = await createWorkbook("orders");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const columnIndex = workbookSpecs.orders.sheets[0]!.columns.indexOf("precio_neto_unitario") + 1;

    expect(workbook.getWorksheet("Pedidos")?.getColumn(columnIndex).numFmt).toBe("0.00000");
  });

  it("formatea las tarifas de venta de Productos con cinco decimales", async () => {
    const bytes = await createWorkbook("products");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const columns = workbookSpecs.products.sheets[0]!.columns;
    const sheet = workbook.getWorksheet("Productos")!;

    for (const field of ["precio_mayorista", "precio_semimayorista", "precio_minorista"]) {
      expect(sheet.getColumn(columns.indexOf(field) + 1).numFmt).toBe("0.00000");
    }
  });

  it("genera fórmulas de insumos amigables con una fila por componente", async () => {
    const bytes = await createWorkbook("inventory-formulas", {
      FórmulasInsumos: [
        [null, "Compuesto PVC negro", "IE-000001", 100, null, "MP-000001", 80, "SI"],
        [null, "Compuesto PVC negro", "IE-000001", 100, null, "MP-000002", 20, "SI"],
      ],
    }, { fileKind: "TEMPLATE" });
    const result = await validateWorkbook("inventory-formulas", bytes as ArrayBuffer);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const headers = workbook.getWorksheet("FórmulasInsumos")?.getRow(1).values;

    expect(result.errors).toEqual([]);
    expect(result.totalRows).toBe(2);
    expect(headers).toContain("Código del insumo resultante");
    expect(headers).toContain("Cantidad del componente");
  });

  it("mantiene la merma fuera de la plantilla de recetas", async () => {
    const bytes = await createWorkbook("recipes");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const rowValues = workbook.getWorksheet("Recetas")?.getRow(1).values;
    const headers = Array.isArray(rowValues) ? rowValues.map(String) : [];
    expect(headers).not.toContain("Merma (%)");
    expect(headers).not.toContain("merma_porcentaje");
    expect(headers).toContain("Destino del resultado");
    expect(headers).toContain("Código del resultado");
    expect(workbook.getWorksheet("Recetas")?.getCell("C2").dataValidation.formulae).toEqual(['"PRODUCCION,ALMACEN"']);
  });

  it("exige costo y fecha cuando se informa stock inicial", async () => {
    const bytes = await createWorkbook("inventory", {
      "Almacén": [[null, "PVC", "Cuero negro", "MATERIA_PRIMA", "Polímeros Andinos SAC", null, "PEN", null, null, null, "M2", null, null, "OPTIONAL", 20, "SI", "PRINCIPAL", 100]],
    });
    const result = await validateWorkbook("inventory", bytes as ArrayBuffer);
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: "costo_unitario_pen", code: "REQUIRED_FIELD" }),
      expect.objectContaining({ field: "fecha_inicial", code: "REQUIRED_FIELD" }),
    ]));
  });

  it("explica cada columna con encabezados amigables y sin la columna accion", async () => {
    const bytes = await createWorkbook("inventory");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const instructions = workbook.getWorksheet("Instrucciones");
    const items = workbook.getWorksheet("Almacén");
    const instructionText = instructions?.getColumn(2).values.map(String).join(" ") ?? "";

    expect(instructionText).toContain("etiqueta temporal");
    expect(instructionText).toContain("Un código vacío crea un registro");
    expect(items?.getRow(1).values).toContain("Unidad de medida");
    expect(items?.getRow(1).values).toContain("Costo unitario");
    expect(items?.getRow(1).values).toContain("Código de producto del proveedor");
    expect(items?.getRow(1).values).toContain("Precio neto");
    expect(items?.getRow(1).values).toContain("IGV (%)");
    expect(items?.getRow(1).values).toContain("Costo total");
    expect(items?.getRow(1).values).toContain("Tipo de presentación");
    expect(items?.getRow(1).values).toContain("Contenido por presentación");
    expect(items?.getRow(1).values).toContain("Material del componente");
    expect(items?.getCell("W2").dataValidation.formulae).toEqual(['"EXP,TR,PU,EVA"']);
    expect(items?.getRow(1).values).not.toContain("Costo unitario (PEN)");
    expect(items?.getRow(1).values).not.toContain("Código anterior");
    expect(items?.getRow(1).values).not.toContain("accion");
    expect(items?.getRow(1).getCell(1).note).toContain("Código oficial");
    expect(instructionText).toContain("Código o referencia con la que el proveedor identifica este producto");
    expect(instructionText).toContain("precio_neto × (1 + IGV/100)");
  });

  it("acepta archivos anteriores sin las columnas nuevas de costo de referencia", async () => {
    const bytes = await createWorkbook("inventory");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet = workbook.getWorksheet("Almacén")!;
    const header = sheet.getRow(1);
    const newColumns = ["Código de producto del proveedor", "Precio neto", "IGV (%)", "Costo total", "Tipo de presentación", "Contenido por presentación"];
    for (let index = 1; index <= header.cellCount; index += 1) {
      if (newColumns.includes(String(header.getCell(index).value ?? ""))) header.getCell(index).value = null;
    }
    const result = await validateWorkbook("inventory", await workbook.xlsx.writeBuffer() as ArrayBuffer);
    expect(result.errors.filter((error) => error.code === "MISSING_HEADER")).toEqual([]);
  });

  it("convierte encabezados amigables, tolera columnas reordenadas y admite encabezados técnicos", async () => {
    const bytes = await createWorkbook("products", {
      Productos: [["PROD-TEMP-1", null, "I0034", "Zapato clásico", "Calzado", "Modelo de prueba", "SI", null, "D38", "NEG", null, "UN", 0, 120, "SI"]],
    });
    const reordered = new ExcelJS.Workbook();
    await reordered.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof reordered.xlsx.load>[0]);
    const products = reordered.getWorksheet("Productos")!;
    expect(products.getRow(1).values).toContain("Material");
    expect(products.getCell("P2").dataValidation.formulae).toEqual(['"EXP,TR,PU,EVA,RB"']);
    for (const rowNumber of [1, 2]) {
      const first = products.getCell(rowNumber, 1).value;
      products.getCell(rowNumber, 1).value = products.getCell(rowNumber, 2).value;
      products.getCell(rowNumber, 2).value = first;
    }
    const reorderedBytes = await reordered.xlsx.writeBuffer();
    const reorderedResult = await validateWorkbook("products", reorderedBytes as ArrayBuffer);
    expect(reorderedResult.errors).toEqual([]);
    expect(reorderedResult.data.Productos[0].values.nombre).toBe("Zapato clásico");

    const legacy = new ExcelJS.Workbook();
    await legacy.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof legacy.xlsx.load>[0]);
    workbookSpecs.products.sheets.forEach((spec) => {
      const row = legacy.getWorksheet(spec.name)!.getRow(1);
      spec.columns.forEach((column, index) => { row.getCell(index + 1).value = column; });
    });
    const legacyBytes = await legacy.xlsx.writeBuffer();
    expect((await validateWorkbook("products", legacyBytes as ArrayBuffer)).errors).toEqual([]);
  });

  it("incluye los almacenes registrados en una lista desplegable y usa PRINCIPAL como respaldo", async () => {
    const registeredBytes = await createWorkbook("inventory", {}, {
      warehouses: [
        { code: "PRINCIPAL", name: "Almacén principal" },
        { code: "INSUMOS", name: "Almacén de insumos" },
      ],
      suppliers: [{ name: "Polímeros Andinos SAC" }, { name: "Química Industrial SAC" }],
      currencies: [{ code: "PEN", name: "Sol peruano" }, { code: "USD", name: "Dólar estadounidense" }],
    });
    const registeredWorkbook = new ExcelJS.Workbook();
    await registeredWorkbook.xlsx.load(Buffer.from(registeredBytes as ArrayBuffer) as unknown as Parameters<typeof registeredWorkbook.xlsx.load>[0]);
    const registeredList = registeredWorkbook.getWorksheet("_Listas");
    const inventorySheet = registeredWorkbook.getWorksheet("Almacén");
    const movementValidation = inventorySheet?.getCell("Q2").dataValidation;
    const supplierValidation = inventorySheet?.getCell("E2").dataValidation;
    const currencyValidation = inventorySheet?.getCell("G2").dataValidation;

    expect(registeredList?.state).toBe("veryHidden");
    expect(registeredList?.getColumn(1).values).toEqual([undefined, "almacen_codigo", "PRINCIPAL", "INSUMOS"]);
    expect(movementValidation?.type).toBe("list");
    expect(movementValidation?.formulae).toEqual(["'_Listas'!$A$2:$A$3"]);
    expect(supplierValidation?.formulae).toEqual(["'_Listas'!$C$2:$C$3"]);
    expect(currencyValidation?.formulae).toEqual(["'_Listas'!$D$2:$D$3"]);

    const fallbackBytes = await createWorkbook("inventory");
    const fallbackWorkbook = new ExcelJS.Workbook();
    await fallbackWorkbook.xlsx.load(Buffer.from(fallbackBytes as ArrayBuffer) as unknown as Parameters<typeof fallbackWorkbook.xlsx.load>[0]);
    expect(fallbackWorkbook.getWorksheet("_Listas")?.getCell("A2").value).toBe("PRINCIPAL");
  });

  it("permite crear materias primas y componentes sin proveedor ni moneda predeterminados", async () => {
    const bytes = await createWorkbook("inventory", {
      "Almacén": [
        [null, "PVC", "PVC flexible", "MATERIA_PRIMA", null, null, null, null, null, null, "KG", null, null, "OPTIONAL", 10, "SI"],
        [null, "VIRA", "Vira negra", "COMPONENTE", null, null, null, null, null, null, "M", null, null, "NONE", 10, "SI"],
      ],
    }, { fileKind: "TEMPLATE" });
    const result = await validateWorkbook("inventory", bytes as ArrayBuffer);
    expect(result.errors).toEqual([]);
  });

  it("permite registrar un insumo elaborado sin proveedor ni moneda", async () => {
    const bytes = await createWorkbook("inventory", {
      "Almacén": [[null, "CMP", "Compuesto interno", "INSUMO_ELABORADO", null, null, null, null, null, null, "KG", null, null, "OPTIONAL", 10, "SI"]],
    }, { fileKind: "TEMPLATE" });
    const result = await validateWorkbook("inventory", bytes as ArrayBuffer);
    expect(result.errors).toEqual([]);
  });

  it("valida que la presentación de Almacén esté completa y tenga contenido positivo", async () => {
    const incompleteBytes = await createWorkbook("inventory", {
      "Almacén": [[null, "PVC", "PVC flexible", "MATERIA_PRIMA", "Polímeros Andinos SAC", null, "PEN", null, null, null, "KG", "BOLSA", null, "OPTIONAL", 10, "SI"]],
    }, { fileKind: "TEMPLATE" });
    const incomplete = await validateWorkbook("inventory", incompleteBytes as ArrayBuffer);
    expect(incomplete.errors).toContainEqual(expect.objectContaining({ field: "contenido_por_presentacion", code: "REQUIRED_FIELD" }));

    const validBytes = await createWorkbook("inventory", {
      "Almacén": [[null, "PVC", "PVC flexible", "MATERIA_PRIMA", "Polímeros Andinos SAC", null, "PEN", null, null, null, "KG", "BOLSA", 50, "OPTIONAL", 10, "SI"]],
    }, { fileKind: "TEMPLATE" });
    expect((await validateWorkbook("inventory", validBytes as ArrayBuffer)).errors).toEqual([]);
  });

  it("acepta un reporte que conserva el mismo formato de la plantilla", async () => {
    const bytes = await createWorkbook("products", {
      Productos: [["ZAP-001", "ZAP-001", "I0034", "Zapato clásico", "Calzado", "Modelo de prueba", "SI", "ZAP-001-D38-NEG", "D38", "NEG", null, "UN", 0, 120, "SI"]],
    });
    const result = await validateWorkbook("products", bytes as ArrayBuffer);

    expect(result.totalRows).toBe(1);
    expect(result.errors).toEqual([]);
    expect(result.importMode).toBe("ONLY_NEW");
  });

  it("acepta registros nuevos sin código usando una referencia de carga", async () => {
    const bytes = await createWorkbook("orders", {
      Pedidos: [["PEDIDO-NUEVO-1", null, "CLI-01", null, "2026-10-01", null, "PEN", 1, "BORRADOR", null, null, 1, "SKU-01", null, null, null, 2, 10]],
    });
    const result = await validateWorkbook("orders", bytes as ArrayBuffer);

    expect(result.errors).toEqual([]);
  });

  it("detecta claves repetidas antes de confirmar la importación", async () => {
    const bytes = await createWorkbook("orders", {
      Pedidos: [
        ["REF-1", "PED-001", "CLI-01", null, "2026-10-01", null, "PEN", 1, "BORRADOR", null, null, 1, "SKU-01", null, null, null, 2, 10],
        ["REF-2", "ped-001", "CLI-02", null, "2026-10-02", null, "PEN", 1, "BORRADOR", null, null, 1, "SKU-02", null, null, null, 3, 12],
      ],
    });
    const result = await validateWorkbook("orders", bytes as ArrayBuffer);

    expect(result.errors).toContainEqual(expect.objectContaining({ code: "DUPLICATE_CONFLICT", rowNumber: 3 }));
  });

  it("omite una fila idéntica repetida y la informa como advertencia", async () => {
    const bytes = await createWorkbook("orders", {
      Pedidos: [
        ["REF-1", "PED-001", "CLI-01", null, "2026-10-01", null, "PEN", 1, "BORRADOR", null, null, 1, "SKU-01", null, null, null, 2, 10],
        ["REF-1", "PED-001", "CLI-01", null, "2026-10-01", null, "PEN", 1, "BORRADOR", null, null, 1, "SKU-01", null, null, null, 2, 10],
      ],
    });
    const result = await validateWorkbook("orders", bytes as ArrayBuffer);

    expect(result.errors).toEqual([]);
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: "DUPLICATE_IDENTICAL_SKIPPED", rowNumber: 3 }));
    expect(result.data.Pedidos).toHaveLength(1);
  });

  it("no incluye la columna de tasa de IGV en el formato de Compras", async () => {
    const bytes = await createWorkbook("purchases");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const headers = workbook.getWorksheet("Compras")?.getRow(1).values;
    expect(headers).not.toContain("IGV (%)");
    expect(headers).not.toContain("tasa_igv");
    expect(headers).toContain("Precio sin IGV por unidad");
  });

  it("tolera la columna heredada IGV (%) en archivos de Compras anteriores", async () => {
    const bytes = await createWorkbook("purchases");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes as ArrayBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet = workbook.getWorksheet("Compras")!;
    sheet.getRow(1).getCell(28).value = "IGV (%)";
    const result = await validateWorkbook("purchases", await workbook.xlsx.writeBuffer() as ArrayBuffer);

    expect(result.errors.filter((error) => error.code === "UNKNOWN_HEADER" || error.code === "DUPLICATE_HEADER")).toEqual([]);
  });

  it("marca como error los valores no numéricos y acepta guiones como vacío", async () => {
    const bytes = await createWorkbook("inventory", {
      "Almacén": [[null, "PVC", "PVC flexible", "MATERIA_PRIMA", "Polímeros Andinos SAC", null, "PEN", "abc", "18", null, "KG", null, null, "OPTIONAL", "diez", "SI", "PRINCIPAL", "-"]],
    });
    const result = await validateWorkbook("inventory", bytes as ArrayBuffer);

    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ sheet: "Almacén", field: "precio_neto", column: "Precio neto", value: "abc", code: "INVALID_NUMBER" }),
      expect.objectContaining({ sheet: "Almacén", field: "stock_minimo", column: "Stock mínimo", value: "diez", code: "INVALID_NUMBER" }),
    ]));
    expect(result.errors.some((error) => error.field === "stock_inicial" && error.code === "INVALID_NUMBER")).toBe(false);
  });

  it("rechaza precios no numéricos en Compras", async () => {
    const bytes = await createWorkbook("purchases", {
      Compras: [["COMP-001", null, 1, "2026-10-01", "PROV-01", "FACTURA", "F001", "1", "PEN", 1, "PENDIENTE", null, 1, 1, "MAT-01", null, null, 2, "SACO", 5, "KG", "abc"]],
    });
    const result = await validateWorkbook("purchases", bytes as ArrayBuffer);

    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ sheet: "Compras", field: "precio_neto_unidad_base", column: "Precio sin IGV por unidad", value: "abc", code: "INVALID_NUMBER", suggestion: expect.stringContaining("número") }),
    ]));
  });

  it("detalla la columna y la corrección sugerida cuando falta un dato obligatorio", async () => {
    const bytes = await createWorkbook("orders", {
      Pedidos: [["PEDIDO-1", null, null, null, "2026-10-01", null, "PEN", 1, "BORRADOR", null, null, 1, "SKU-01", null, null, null, 2, 10]],
    });
    const result = await validateWorkbook("orders", bytes as ArrayBuffer);
    const error = result.errors.find((item) => item.field === "cliente_codigo");

    expect(error).toEqual(expect.objectContaining({
      sheet: "Pedidos",
      rowNumber: 2,
      column: "Código de cliente",
      value: "",
      code: "REQUIRED_FIELD",
      suggestion: "Completa esta celda antes de volver a validar.",
    }));
  });

  it("permite varios lotes distintos para una misma línea de compra", async () => {
    const bytes = await createWorkbook("purchases", {
      Compras: [
        ["COMP-001", null, 1, "2026-10-01", "PROV-01", "FACTURA", "F001", "1", "PEN", 1, "PENDIENTE", null, 1, 1, "MAT-01", "LOTE-A", null, 2, "SACO", 5, "KG", 10],
        ["COMP-001", null, 1, "2026-10-01", "PROV-01", "FACTURA", "F001", "1", "PEN", 1, "PENDIENTE", null, 1, 2, "MAT-01", "LOTE-B", null, 2, "SACO", 5, "KG", 10],
      ],
    });
    const result = await validateWorkbook("purchases", bytes as ArrayBuffer);

    expect(result.errors.filter((error) => error.code === "DUPLICATE_ROW")).toEqual([]);
  });
});
