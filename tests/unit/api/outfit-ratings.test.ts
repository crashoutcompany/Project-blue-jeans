import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/admitted", () => ({
  assertAdmittedSession: vi.fn(),
}));

vi.mock("@/lib/outfits/outfit-ratings", () => ({
  loadOutfitRatings: vi.fn(),
  saveOutfitRating: vi.fn(),
}));

import { assertAdmittedSession } from "@/lib/auth/admitted";
import {
  loadOutfitRatings,
  saveOutfitRating,
} from "@/lib/outfits/outfit-ratings";
import { GET, PUT } from "@/app/api/outfit-ratings/route";

const gate = vi.mocked(assertAdmittedSession);
const load = vi.mocked(loadOutfitRatings);
const save = vi.mocked(saveOutfitRating);

const A = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
const B = "b47ac10b-58cc-4372-a567-0e02b2c3d479";

const sessionUser = {
  ok: true as const,
  userId: "session-user",
  membership: {
    userId: "session-user",
    accessRole: "wearer" as const,
    credentialSource: "user_byok" as const,
    status: "active" as const,
    persisted: true,
  },
};

function put(body: unknown) {
  return PUT(
    new Request("http://localhost/api/outfit-ratings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

describe("/api/outfit-ratings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gate.mockResolvedValue(sessionUser);
  });

  it("GET lists the session user's ratings as key and rating", async () => {
    load.mockResolvedValue([
      {
        key: `${B},${A}`,
        garmentIds: [B, A],
        rating: "dislike",
        updatedAt: "2026-12-01T10:00:00.000Z",
      },
    ]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      ratings: [{ key: `${B},${A}`, rating: "dislike" }],
    });
    expect(load).toHaveBeenCalledWith("session-user");
  });

  it("PUT rates for the session user, ignoring any user id in the body", async () => {
    save.mockResolvedValue({ ok: true, key: `${B},${A}`, rating: "like" });
    const res = await put({ garmentIds: [A, B], rating: "like", userId: "someone-else" });
    expect(res.status).toBe(200);
    expect(save).toHaveBeenCalledWith("session-user", [A, B], "like");
  });

  it("PUT clears with null", async () => {
    save.mockResolvedValue({ ok: true, key: `${B},${A}`, rating: null });
    await put({ garmentIds: [A, B], rating: null });
    expect(save).toHaveBeenCalledWith("session-user", [A, B], null);
  });

  it("PUT rejects an unknown rating", async () => {
    const res = await put({ garmentIds: [A], rating: "meh" });
    expect(res.status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });

  it("PUT reports pieces that are not the user's as not found", async () => {
    save.mockResolvedValue({ ok: false, message: "That outfit was not found." });
    const res = await put({ garmentIds: [A], rating: "like" });
    expect(res.status).toBe(404);
  });

  it("refuses when not admitted", async () => {
    gate.mockResolvedValue({ ok: false, status: 403, message: "Not admitted." } as never);
    expect((await GET()).status).toBe(403);
    expect((await put({ garmentIds: [A], rating: "like" })).status).toBe(403);
    expect(load).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});
