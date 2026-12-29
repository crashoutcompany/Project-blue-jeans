import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/admitted", () => ({
  assertAdmittedSession: vi.fn(),
}));

vi.mock("@/lib/credentials/resolve", () => ({
  resolveUploadThingToken: vi.fn(),
}));

vi.mock("uploadthing/next", () => ({
  createRouteHandler: vi.fn(),
}));

vi.mock("@/app/api/uploadthing/core", () => ({
  ourFileRouter: {},
}));

import { assertAdmittedSession } from "@/lib/auth/admitted";
import { resolveUploadThingToken } from "@/lib/credentials/resolve";
import { createRouteHandler } from "uploadthing/next";
import { GET, POST } from "@/app/api/uploadthing/route";

const admitted = vi.mocked(assertAdmittedSession);
const resolveToken = vi.mocked(resolveUploadThingToken);
const createHandler = vi.mocked(createRouteHandler);

describe("POST /api/uploadthing", () => {
  beforeEach(() => {
    admitted.mockReset();
    resolveToken.mockReset();
    createHandler.mockReset();
    createHandler.mockReturnValue({
      GET: vi.fn(),
      POST: vi.fn(async () => new Response("ok")),
    } as never);
  });

  it("does not require a session for UploadThing callbacks", async () => {
    resolveToken.mockResolvedValue({
      ok: true,
      token: "wearer-token",
      connectionId: "c1",
      source: "user_byok",
    });
    const res = await POST(
      new Request("http://localhost/api/uploadthing", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "uploadthing-hook": "callback",
        },
        body: JSON.stringify({
          status: "uploaded",
          metadata: { userId: "u1" },
          file: { key: "file-a" },
        }),
      }),
    );
    expect(res.status).toBe(200);
    expect(admitted).not.toHaveBeenCalled();
    expect(createHandler).toHaveBeenCalledWith(
      expect.objectContaining({
        config: { token: "wearer-token" },
      }),
    );
  });

  it("answers every rejected callback the same way", async () => {
    const hook = () =>
      POST(
        new Request("http://localhost/api/uploadthing", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "uploadthing-hook": "callback",
          },
          body: JSON.stringify({ metadata: { userId: "probe" } }),
        }),
      );

    resolveToken.mockResolvedValueOnce({
      ok: false,
      message: "This account has not been admitted to Blue Jeans.",
    });
    const notAdmitted = await hook();
    resolveToken.mockResolvedValueOnce({
      ok: false,
      message: "Connect UploadThing in Settings before uploading photos.",
    });
    const notConnected = await hook();

    expect(notAdmitted.status).toBe(401);
    expect(notConnected.status).toBe(401);
    expect(await notAdmitted.json()).toEqual({
      message: "Invalid UploadThing callback.",
    });
    expect(await notConnected.json()).toEqual({
      message: "Invalid UploadThing callback.",
    });
    expect(createHandler).not.toHaveBeenCalled();
  });

  it("still requires admission for browser uploads", async () => {
    admitted.mockResolvedValue({
      ok: false,
      status: 401,
      message: "Sign in to continue.",
    });
    const res = await POST(
      new Request("http://localhost/api/uploadthing", {
        method: "POST",
      }),
    );
    expect(res.status).toBe(401);
    expect(createHandler).not.toHaveBeenCalled();
  });
});

describe("GET /api/uploadthing", () => {
  beforeEach(() => {
    admitted.mockReset();
    resolveToken.mockReset();
    createHandler.mockReset();
  });

  it("serves the route config without a connected UploadThing token", async () => {
    // Every uploader fetches this on mount; with no token resolved it used to
    // 409 once per uploader (#107).
    admitted.mockResolvedValue({ ok: true, userId: "u1" } as never);
    const res = await GET(
      new Request("http://localhost/api/uploadthing") as never,
    );
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
    expect(resolveToken).not.toHaveBeenCalled();
    expect(createHandler).not.toHaveBeenCalled();
  });

  it("still requires admission", async () => {
    admitted.mockResolvedValue({
      ok: false,
      status: 401,
      message: "Sign in to continue.",
    });
    const res = await GET(
      new Request("http://localhost/api/uploadthing") as never,
    );
    expect(res.status).toBe(401);
    expect(resolveToken).not.toHaveBeenCalled();
  });
});
