import { hash } from "@node-rs/argon2";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import defaultPlantTypes from "./default-plant-types.json" with { type: "json" };

loadEnv({ path: ".env.local", quiet: true });
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL no está configurada.");
const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }) });
const permissionCodes = [
  "dashboard.read", "catalogs.read", "catalogs.manage",
  "users.read", "users.create", "users.update", "users.deactivate",
  "roles.read", "roles.manage",
  "sessions.read", "sessions.revoke",
  "audit.read",
  "purchases.read", "purchases.create", "purchases.update", "purchases.submit", "purchases.approve", "purchases.reject", "purchases.reverse", "purchases.export",
  "inventory.read", "inventory.create_item", "inventory.delete", "inventory.image_manage", "inventory.adjust_request", "inventory.adjust_approve", "inventory.adjust_value_request", "inventory.adjust_value_approve", "inventory.opening_import", "inventory.export",
  "recipes.read", "recipes.create", "recipes.update", "recipes.activate", "recipes.archive", "recipes.export",
  "costs.read", "costs.manage",
  "production.read", "production.create", "production.release", "production.start", "production.complete", "production.cancel", "production.scrap",
  "machinery.read", "machinery.create", "machinery.maintenance",
  "products.read", "products.create", "products.update", "products.image_manage", "products.export",
  "quotations.read", "quotations.create", "quotations.update", "quotations.send", "quotations.approve", "quotations.reject", "quotations.convert", "quotations.print",
  "sales.read", "sales.create", "sales.update", "sales.issue", "sales.void", "sales.payment", "sales.print",
  "orders.read", "orders.create", "orders.update", "orders.confirm", "orders.link_production", "orders.dispatch", "orders.deliver", "orders.cancel", "orders.export",
  "pick_pack.read", "pick_pack.create", "pick_pack.update", "pick_pack.ready", "pick_pack.print",
  "calendar.read", "calendar.create", "calendar.update", "calendar.delete",
  "whiteboard.read", "whiteboard.manage",
  "imports.read", "imports.preview", "imports.confirm",
] as const;

async function main() {
  const companyName = "LK Innovacion de Suelas para Calzado E.I.R.L.";
  const legacyNames = ["LK INNOVACION", "Lk Innovacion de Suelas para Calzado E.I.R.L."];
  const company =
    (await prisma.company.findFirst({ where: { name: { in: [...legacyNames, companyName] } } })) ??
    (await prisma.company.create({ data: { name: companyName } }));

  await Promise.all([
    prisma.unitOfMeasure.upsert({ where: { companyId_code: { companyId: company.id, code: "KG" } }, update: {}, create: { companyId: company.id, code: "KG", name: "Kilogramo", symbol: "kg", decimalPlaces: 3 } }),
    prisma.unitOfMeasure.upsert({ where: { companyId_code: { companyId: company.id, code: "UND" } }, update: {}, create: { companyId: company.id, code: "UND", name: "Unidad", symbol: "und", decimalPlaces: 0 } }),
    prisma.unitOfMeasure.upsert({ where: { companyId_code: { companyId: company.id, code: "L" } }, update: {}, create: { companyId: company.id, code: "L", name: "Litro", symbol: "L", decimalPlaces: 3 } }),
    prisma.currency.upsert({ where: { companyId_code: { companyId: company.id, code: "PEN" } }, update: { isBase: true }, create: { companyId: company.id, code: "PEN", name: "Sol peruano", symbol: "S/", isBase: true } }),
    prisma.currency.upsert({ where: { companyId_code: { companyId: company.id, code: "USD" } }, update: {}, create: { companyId: company.id, code: "USD", name: "Dólar estadounidense", symbol: "$" } }),
    prisma.warehouse.upsert({ where: { companyId_code: { companyId: company.id, code: "PRINCIPAL" } }, update: {}, create: { companyId: company.id, code: "PRINCIPAL", name: "Almacén principal" } }),
  ]);
  await prisma.plantType.createMany({
    data: defaultPlantTypes.map((name) => ({ companyId: company.id, name, normalizedName: name })),
    skipDuplicates: true,
  });
  const groupedSizes = [
    { group: "BABY" as const, prefix: "B", minimum: 20, maximum: 26, sortBase: 0 },
    { group: "CHILD" as const, prefix: "N", minimum: 21, maximum: 33, sortBase: 1000 },
    { group: "YOUTH" as const, prefix: "J", minimum: 33, maximum: 38, sortBase: 2000 },
    { group: "WOMEN" as const, prefix: "D", minimum: 34, maximum: 40, sortBase: 3000 },
    { group: "MEN" as const, prefix: "C", minimum: 38, maximum: 44, sortBase: 4000 },
  ].flatMap((definition) => Array.from(
    { length: definition.maximum - definition.minimum + 1 },
    (_, index) => ({ ...definition, numericValue: definition.minimum + index }),
  ));
  await Promise.all(groupedSizes.map((size) => prisma.size.upsert({
    where: { companyId_code: { companyId: company.id, code: `${size.prefix}${size.numericValue}` } },
    update: { name: String(size.numericValue), group: size.group, numericValue: size.numericValue, sortOrder: size.sortBase + size.numericValue },
    create: { companyId: company.id, code: `${size.prefix}${size.numericValue}`, name: String(size.numericValue), group: size.group, numericValue: size.numericValue, sortOrder: size.sortBase + size.numericValue },
  })));

  const permissions = await Promise.all(
    permissionCodes.map((code) => {
      const [module, action] = code.split(".");
      return prisma.permission.upsert({
        where: { companyId_code: { companyId: company.id, code } },
        update: { module, action },
        create: { companyId: company.id, code, module, action },
      });
    }),
  );

  const superadminRole = await prisma.role.upsert({
    where: { companyId_code: { companyId: company.id, code: "SUPERADMIN" } },
    update: { name: "Superadministrador", isSystem: true },
    create: { companyId: company.id, code: "SUPERADMIN", name: "Superadministrador", description: "Acceso total a la plataforma", isSystem: true },
  });

  await prisma.rolePermission.createMany({
    data: permissions.map((permission) => ({ roleId: superadminRole.id, permissionId: permission.id })),
    skipDuplicates: true,
  });

  const adminRole = await prisma.role.upsert({
    where: { companyId_code: { companyId: company.id, code: "ADMIN" } },
    update: { name: "Administrador", isSystem: true },
    create: { companyId: company.id, code: "ADMIN", name: "Administrador", description: "Administración operativa sin gestión de accesos", isSystem: true },
  });
  const adminPermissions = permissions.filter((permission) =>
    !permission.code.startsWith("users.") && !permission.code.startsWith("roles.") && !permission.code.startsWith("sessions.") && !permission.code.startsWith("audit."),
  );
  await prisma.rolePermission.createMany({
    data: adminPermissions.map((permission) => ({ roleId: adminRole.id, permissionId: permission.id })),
    skipDuplicates: true,
  });

  async function upsertBootstrapUser(prefix: "SUPERADMIN" | "ADMIN", roleId: string, defaultName: string) {
    const username = process.env[`SEED_${prefix}_USERNAME`]?.trim().toLowerCase();
    const email = process.env[`SEED_${prefix}_EMAIL`]?.trim().toLowerCase() || `${username}@internal.lkinnovacion`;
    const password = process.env[`SEED_${prefix}_PASSWORD`];
    if (!username || !password) return;
    const user = await prisma.user.upsert({
      where: { username },
      update: { username, name: defaultName, status: "ACTIVE", passwordHash: await hash(password), mustChangePassword: true },
      create: { companyId: company.id, username, email, name: defaultName, passwordHash: await hash(password), mustChangePassword: true },
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId } },
      update: {},
      create: { userId: user.id, roleId },
    });
  }

  await upsertBootstrapUser("SUPERADMIN", superadminRole.id, "Superadministrador");
  await upsertBootstrapUser("ADMIN", adminRole.id, "Administrador");

  console.log("Catálogos base, roles y usuarios iniciales preparados.");
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
