import { beforeEach, describe, expect, it, vi } from "vitest";

const callOrder: string[] = [];
const getSupabaseEnvMock = vi.fn();
const createServerClientMock = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => {
    callOrder.push("cookies");
    return { getAll: () => [], set: vi.fn() };
  },
}));

vi.mock("next/server", () => ({
  connection: async () => {
    callOrder.push("connection");
  },
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) => {
    callOrder.push("createServerClient");
    return createServerClientMock(...args);
  },
}));

vi.mock("@/lib/supabase/config", () => ({
  getSupabaseEnv: () => getSupabaseEnvMock(),
}));

import { createSupabaseServerClient } from "@/lib/supabase/server";

describe("createSupabaseServerClient Cache Components safety (Mocked)", () => {
  beforeEach(() => {
    callOrder.length = 0;
    vi.clearAllMocks();
  });

  it("awaits connection() after cookies() and before creating the Supabase client (Date.now() stays out of prerender)", async () => {
    getSupabaseEnvMock.mockReturnValue({
      url: "http://127.0.0.1:55321",
      anonKey: "sb_publishable_test",
      isConfigured: true,
      rejectionReason: null,
    });
    createServerClientMock.mockReturnValue({ auth: {} });

    const client = await createSupabaseServerClient();

    expect(client).not.toBeNull();
    expect(callOrder).toEqual(["cookies", "connection", "createServerClient"]);
  });

  it("returns null without touching request APIs or creating a client when configuration is invalid (fail closed)", async () => {
    getSupabaseEnvMock.mockReturnValue({
      url: null,
      anonKey: null,
      isConfigured: false,
      rejectionReason: "missing",
    });

    expect(await createSupabaseServerClient()).toBeNull();
    expect(callOrder).toEqual([]);
    expect(createServerClientMock).not.toHaveBeenCalled();
  });
});
