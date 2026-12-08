import { neon } from "@neondatabase/serverless";
import { test, expect, type Page } from "@playwright/test";

import { TESTER_ID } from "../lib/auth/config";
import { productTodayIso } from "../lib/time/product-timezone";

/** Fixed ids so a crashed run's leftover rows are cleaned up by the next one. */
const id = (n: number) => `7d1e4b20-5a3c-4f19-9c82-0000000000${n}`;
const OUTFIT_ID = id(99);

const PIECES = [
  { id: id(11), category: "tops", name: "E2E new top 1" },
  { id: id(12), category: "tops", name: "E2E new top 2" },
  { id: id(13), category: "tops", name: "E2E new top 3" },
  { id: id(14), category: "tops", name: "E2E new top 4" },
  { id: id(15), category: "tops", name: "E2E new top 5" },
  { id: id(21), category: "bottoms", name: "E2E new jeans" },
  { id: id(31), category: "shoes", name: "E2E new boots" },
] as const;

/** 1×1 PNG data URI: skips the image optimizer and needs no UploadThing. */
const PIXEL_DATA_URI =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const databaseUrl = process.env.DATABASE_URL;

function db() {
  return neon(databaseUrl!);
}

async function removeSeed() {
  const sql = db();
  await sql`DELETE FROM outfits WHERE id = ${OUTFIT_ID}::uuid`;
  const ids = PIECES.map((p) => p.id);
  await sql`DELETE FROM outfit_garments WHERE garment_id = ANY(${ids}::uuid[])`;
  await sql`DELETE FROM garments WHERE id = ANY(${ids}::uuid[])`;
}

/** Seven pieces and today's Outfit (top 1 + jeans + boots), not yet worn. */
async function seed() {
  const sql = db();
  const today = productTodayIso();
  for (const [i, piece] of PIECES.entries()) {
    // Oldest in the closet, so these lead the never-worn tie.
    await sql`
      INSERT INTO garments
        (id, image_url, category, name, description, user_id, created_at)
      VALUES (
        ${piece.id}::uuid,
        ${PIXEL_DATA_URI},
        ${piece.category},
        ${piece.name},
        'Seeded by e2e/try-something-new.spec.ts',
        ${TESTER_ID},
        timestamptz '2000-01-01' + ${i} * interval '1 minute'
      )
    `;
  }
  const worn = [id(11), id(21), id(31)];
  await sql`
    DELETE FROM outfit_wears
    WHERE user_id = ${TESTER_ID} AND worn_on = ${today}::date
  `;
  await sql`
    INSERT INTO outfits (id, user_id, garment_set_key)
    VALUES (${OUTFIT_ID}::uuid, ${TESTER_ID}, ${worn.join(",")})
  `;
  for (const [i, garmentId] of worn.entries()) {
    await sql`
      INSERT INTO outfit_garments (outfit_id, garment_id, sort_order)
      VALUES (${OUTFIT_ID}::uuid, ${garmentId}::uuid, ${i})
    `;
  }
  await sql`
    INSERT INTO outfit_wears (outfit_id, user_id, worn_on)
    VALUES (${OUTFIT_ID}::uuid, ${TESTER_ID}, ${today}::date)
  `;
}

async function openToday(page: Page) {
  await page.goto("/");
  const section = page.getByRole("region", { name: "Try something new" });
  await expect(section).toBeVisible({ timeout: 20_000 });
  return section;
}

async function openClosetPiece(page: Page, name: string) {
  await page.goto("/closet");
  const closet = page.getByTestId("closet-content");
  await expect(closet).toBeVisible({ timeout: 20_000 });
  await closet
    .getByRole("button", { name: new RegExp(`View details for ${name},`) })
    .click();
  return page.getByRole("dialog");
}

async function flagFromToday(page: Page, piece: string, action: string) {
  const section = await openToday(page);
  await section
    .getByRole("button", { name: `Actions for ${piece}` })
    .first()
    .click();
  await page.getByRole("menuitem", { name: action }).click();
  await expect(
    section.getByRole("button", { name: `Actions for ${piece}` }),
  ).toHaveCount(0);
}

/**
 * Combos follow wear counts, both piece flags save and undo from the Closet,
 * and the empty state shows. Seeds straight into the e2e database.
 */
test.describe("try something new (admin)", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });
  // Waiting out the stale closet cache can take a few reloads.
  test.setTimeout(150_000);
  test.skip(!databaseUrl, "needs DATABASE_URL to seed a closet");

  test.beforeAll(async () => {
    await removeSeed();
    await seed();
  });

  test.afterAll(async () => {
    await removeSeed();
  });

  test("follows wear counts, flags and unflags pieces, and empties", async ({
    page,
  }) => {
    // The seed bypassed the app: a no-op edit revalidates the cached closet.
    const refresh = await page.request.patch("/api/closet/garments", {
      data: {
        id: id(11),
        name: "E2E new top 1",
        category: "tops",
        color: "",
        notes: "",
        description: "Seeded by e2e/try-something-new.spec.ts",
        regenerateNameWithAi: false,
        regenerateDescriptionWithAi: false,
      },
    });
    expect(refresh.ok()).toBe(true);

    let section = page.getByRole("region", { name: "Try something new" });
    const combos = () => section.getByTestId("try-new-combo");
    await expect(async () => {
      section = await openToday(page);
      await expect(combos().first()).toContainText(
        "E2E new top 1 · Never worn",
        { timeout: 2_000 },
      );
    }).toPass({ timeout: 30_000 });
    await expect(combos()).toHaveCount(5);

    // Wearing today's Outfit raises top 1's count and moves it off the list.
    await page.getByRole("button", { name: "Wore this" }).first().click();
    await expect(combos().first()).toContainText("E2E new top 2 · Never worn", {
      timeout: 20_000,
    });
    await expect(
      section.getByRole("button", { name: "Actions for E2E new top 1" }),
    ).toHaveCount(0);

    for (const flag of [
      {
        set: "Never suggest this",
        undo: "Allow suggestions again",
        label: "never suggested",
      },
      {
        set: "Mark for retirement",
        undo: "Remove retirement mark",
        label: "marked for retirement",
      },
    ]) {
      await flagFromToday(page, "E2E new top 2", flag.set);

      // Saved: after a fresh load the Closet still shows it, with the undo.
      const sheet = await openClosetPiece(page, "E2E new top 2");
      await expect(
        page.getByRole("button", {
          name: new RegExp(`E2E new top 2, .*${flag.label}`),
          includeHidden: true,
        }),
      ).toHaveCount(1);
      await sheet.getByRole("button", { name: flag.undo }).click();
      await expect(
        sheet.getByRole("button", { name: flag.set }),
      ).toBeEnabled();

      section = await openToday(page);
      await expect(
        section
          .getByRole("button", { name: "Actions for E2E new top 2" })
          .first(),
      ).toBeVisible();
    }

    // No shoes left to suggest: the empty state replaces the combos.
    section = await openToday(page);
    await section
      .getByRole("button", { name: "Actions for E2E new boots" })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Never suggest this" }).click();
    await expect(section.getByText("Not enough to suggest yet")).toBeVisible();
    await expect(combos()).toHaveCount(0);
  });
});
