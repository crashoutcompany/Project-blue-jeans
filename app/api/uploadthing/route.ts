import { NextRequest } from "next/server";
import { connection } from "next/server";
import { createRouteHandler } from "uploadthing/next";
import { extractRouterConfig } from "uploadthing/server";

import { assertAdmittedSession } from "@/lib/auth/admitted";
import { resolveUploadThingToken } from "@/lib/credentials/resolve";
import {
  isUploadThingServerHook,
  resolveUploadThingHookToken,
} from "@/lib/media/uploadthing-hook";
import { ourFileRouter } from "./core";

function runUploadThingHandler(request: NextRequest, token: string) {
  const handler = createRouteHandler({
    router: ourFileRouter,
    config: { token },
  });
  if (request.method === "GET") {
    return handler.GET(request);
  }
  return handler.POST(request);
}

async function handle(request: NextRequest) {
  await connection();

  if (isUploadThingServerHook(request)) {
    const resolved = await resolveUploadThingHookToken(request);
    if (!resolved.ok) {
      // Hooks are unauthenticated: one message for every failure, so the
      // response cannot reveal whether a user id is admitted or connected.
      return Response.json(
        { message: "Invalid UploadThing callback." },
        { status: 401 },
      );
    }
    return runUploadThingHandler(request, resolved.token);
  }

  const gate = await assertAdmittedSession();
  if (!gate.ok) {
    return Response.json(
      { message: gate.message },
      { status: gate.status },
    );
  }

  if (request.method === "GET") {
    // GET only serves the static route config (file types, size limits) that
    // `useUploadThing` fetches on mount; the SDK's own GET returns the same
    // thing and never touches the token. Answer it without resolving one, so
    // a wearer who has not connected UploadThing yet does not get a 409 (and
    // a console error) for every uploader on the page. Uploads (POST) still
    // need a connected token below.
    return Response.json(extractRouterConfig(ourFileRouter));
  }

  const resolved = await resolveUploadThingToken(gate.userId);
  if (!resolved.ok) {
    return Response.json({ message: resolved.message }, { status: 409 });
  }

  return runUploadThingHandler(request, resolved.token);
}

export function GET(request: NextRequest) {
  return handle(request);
}

export function POST(request: NextRequest) {
  return handle(request);
}
