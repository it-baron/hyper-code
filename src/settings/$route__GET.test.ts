import { describe, expect, test } from "bun:test";
import settingsGet from "./$route__GET";
import { mkTestCtx } from "../_testCtx.entry";

interface SettingsStatusFixture {
    readonly openai: { readonly set: boolean };
    readonly anthropic: { readonly set: boolean };
    readonly anthropicOAuth: {
        readonly connected: boolean;
        readonly expiresAt: number | null;
        readonly needsReconnect: boolean;
        readonly loginStatus: "idle" | "pending" | "exchanging" | "failed";
        readonly error: string | null;
    };
    readonly kimi: { readonly set: boolean };
    readonly groq: { readonly set: boolean };
    readonly openrouter: { readonly set: boolean };
    readonly kimiCoding: { readonly loggedIn: boolean; readonly expSec: number | null; readonly loginPending: boolean };
    readonly codex: { readonly loggedIn: boolean; readonly email: string | null; readonly expSec: number | null; readonly loginPending: boolean };
}

interface AccountFixture {
    readonly provider: string;
    readonly account: string;
    readonly label: string;
    readonly model: string;
    readonly source: "file" | "oauth" | "keychain" | "node";
    readonly available: boolean;
    readonly usedPercent: number | null;
    readonly resetsAt: number | null;
    readonly planType: string | null;
    readonly resetCredits: null;
    readonly parkedAgents: number;
    readonly needsReconnect: boolean;
}

interface ButtonOpts {
    readonly label: string;
    readonly action?: { readonly href?: string };
    readonly marks?: { readonly action?: string };
}

function defaultStatus(overrides?: Partial<SettingsStatusFixture>): SettingsStatusFixture {
    return {
        openai: { set: false },
        anthropic: { set: false },
        anthropicOAuth: { connected: false, expiresAt: null, needsReconnect: false, loginStatus: "idle", error: null },
        kimi: { set: false },
        groq: { set: false },
        openrouter: { set: false },
        kimiCoding: { loggedIn: false, expSec: null, loginPending: false },
        codex: { loggedIn: false, email: null, expSec: null, loginPending: false },
        ...overrides,
    };
}

function escapeHtml(value: unknown): string {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch] ?? ch));
}

function makeCtx(opts: {
    readonly status?: Partial<SettingsStatusFixture>;
    readonly accounts?: readonly AccountFixture[];
    readonly listAccountsError?: Error;
}): Context {
    const status = defaultStatus(opts.status);
    const mock = {
        state: {},
        fns: {
            settings: {
                status: async () => status,
            },
            llm: {
                listAccounts: async () => {
                    if (opts.listAccountsError) throw opts.listAccountsError;
                    return [...(opts.accounts ?? [])];
                },
            },
            w: {
                escape: (o: { text: unknown }) => escapeHtml(o.text),
                marks: (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `data-${k}="${escapeHtml(v)}"`).join(" "),
                dot: (o: { state: string; label?: string }) =>
                    `<span class="w-dot-label"><span class="w-dot" data-state="${escapeHtml(o.state)}"></span><span>${escapeHtml(o.label ?? "")}</span></span>`,
                heading: (o: { title: string; meta?: string }) =>
                    `<div class="w-heading"><h2>${escapeHtml(o.title)}</h2>${o.meta ? `<p>${o.meta}</p>` : ""}</div>`,
                card: (o: { body: string }) => `<div class="w-card">${o.body}</div>`,
                page: (o: { page: string; title: string; body: string }) =>
                    `<div data-page="${escapeHtml(o.page)}"><h1>${escapeHtml(o.title)}</h1>${o.body}</div>`,
                button: (b: ButtonOpts) => {
                    const action = b.marks?.action ? ` data-action="${b.marks.action}"` : "";
                    if (b.action?.href) return `<a href="${b.action.href}"${action}>${b.label}</a>`;
                    return `<button${action}>${b.label}</button>`;
                },
            },
        },
    };
    return mock as unknown as Context;
}

function extractClaudeSection(html: string): string {
    const marker = "Claude (Claude Code subscription)";
    const start = html.indexOf(marker);
    expect(start).toBeGreaterThan(-1);
    const end = html.indexOf("</section>", start);
    expect(end).toBeGreaterThan(start);
    return html.slice(start, end);
}

describe("GET /settings — Claude subscription section", () => {
    const req = new Request("http://localhost:3010/settings");

    test("renders not logged in state with link to /llms", async () => {
        const ctx = makeCtx({});
        const page = await settingsGet(ctx, null, { req, params: {} });
        const section = extractClaudeSection(page.main);

        expect(section).toContain("Not logged in");
        expect(section).not.toContain(">Logged in<");
        expect(section).toContain('href="/llms"');
        expect(section).toContain("Connect in LLMs");
    });

    test("renders logged in state with account and plan label", async () => {
        const ctx = makeCtx({
            accounts: [{
                provider: "claude-code",
                account: "default",
                label: "claude-code",
                model: "claude-code:",
                source: "keychain",
                available: true,
                usedPercent: 18,
                resetsAt: null,
                planType: "max",
                resetCredits: null,
                parkedAgents: 0,
                needsReconnect: false,
            }],
        });
        const page = await settingsGet(ctx, null, { req, params: {} });
        const section = extractClaudeSection(page.main);

        expect(section).toContain("Logged in");
        expect(section).toContain("main (Max)");
        expect(section).toContain('href="/llms"');
        expect(section).toContain("Manage in LLMs");
    });

    test("renders multiple Claude accounts, marks partial reconnect, and escapes labels", async () => {
        const ctx = makeCtx({
            status: {
                anthropicOAuth: { connected: true, expiresAt: Date.now() + 3600_000, needsReconnect: false, loginStatus: "idle", error: null },
            },
            accounts: [
                {
                    provider: "claude-code",
                    account: "default",
                    label: "claude-code",
                    model: "claude-code:",
                    source: "keychain",
                    available: true,
                    usedPercent: 10,
                    resetsAt: null,
                    planType: "max",
                    resetCredits: null,
                    parkedAgents: 0,
                    needsReconnect: false,
                },
                {
                    provider: "anthropic-oauth",
                    account: "personal",
                    label: "<script>Personal</script>",
                    model: "anthropic-oauth/personal:",
                    source: "oauth",
                    available: false,
                    usedPercent: null,
                    resetsAt: null,
                    planType: "pro",
                    resetCredits: null,
                    parkedAgents: 0,
                    needsReconnect: true,
                },
            ],
        });
        const page = await settingsGet(ctx, null, { req, params: {} });
        const section = extractClaudeSection(page.main);

        expect(section).toContain("Logged in");
        expect(section).toContain("2 accounts · main (Max), &lt;script&gt;Personal&lt;/script&gt; (Pro) · reconnect required");
        expect(section).not.toContain("<script>");
    });

    test("renders reconnect required when all Claude accounts need reconnect", async () => {
        const ctx = makeCtx({
            accounts: [{
                provider: "anthropic-oauth",
                account: "default",
                label: "Claude managed",
                model: "anthropic-oauth:",
                source: "oauth",
                available: false,
                usedPercent: null,
                resetsAt: null,
                planType: "pro",
                resetCredits: null,
                parkedAgents: 0,
                needsReconnect: true,
            }],
        });
        const page = await settingsGet(ctx, null, { req, params: {} });
        const section = extractClaudeSection(page.main);

        expect(section).toContain("Reconnect required");
        expect(section).toContain("Claude managed (Pro)");
        expect(section).not.toContain("Claude managed (Pro) · reconnect required");
        expect(section).toContain("Manage in LLMs");
    });

    test("falls back to anthropicOAuth status when listAccounts fails", async () => {
        const ctx = makeCtx({
            status: {
                anthropicOAuth: { connected: true, expiresAt: Date.now() + 600_000, needsReconnect: false, loginStatus: "idle", error: null },
            },
            listAccountsError: new Error("inventory unavailable"),
        });
        const page = await settingsGet(ctx, null, { req, params: {} });
        const section = extractClaudeSection(page.main);

        expect(section).toContain("Logged in");
        expect(section).toMatch(/\d+s left/);
        expect(section).toContain("Manage in LLMs");
    });
});

describe("GET /settings and POST /settings/env", () => {
    test("renders all 5 API key rows with explicit labels, autocomplete=off, hints, and status dots", async () => {
        const ctx = await mkTestCtx();
        ctx.env.OPENAI_API_KEY = "sk-test-openai";
        ctx.env.GROQ_API_KEY = "gsk-test-groq";
        delete ctx.env.ANTHROPIC_API_KEY;
        delete ctx.env.KIMI_API_KEY;
        delete ctx.env.OPENROUTER_API_KEY;

        const res = await ctx.fns.procs.http.dispatch({ url: "/settings" });
        expect(res.status).toBe(200);
        const html = await res.text();

        expect(html).toContain('data-page="settings"');
        expect(html).toContain("data-settings-keys");
        expect(html).toContain('class="w-card"');

        const providers = [
            { slug: "openai", label: "OpenAI", key: "OPENAI_API_KEY", hint: "openai:gpt-…", set: true },
            { slug: "anthropic", label: "Anthropic", key: "ANTHROPIC_API_KEY", hint: "anthropic:claude-…", set: false },
            { slug: "kimi", label: "Kimi (Moonshot)", key: "KIMI_API_KEY", hint: "kimi:kimi-k2-…", set: false },
            { slug: "groq", label: "Groq", key: "GROQ_API_KEY", hint: "groq:llama-…", set: true },
            { slug: "openrouter", label: "OpenRouter", key: "OPENROUTER_API_KEY", hint: "openrouter:…", set: false },
        ];

        for (const p of providers) {
            expect(html).toContain(`for="env-key-${p.slug}"`);
            expect(html).toContain(`id="env-key-${p.slug}"`);
            expect(html).toContain(`aria-describedby="env-hint-${p.slug}"`);
            expect(html).toContain(`id="env-hint-${p.slug}" class="settings-key-prefix">${p.hint}</span>`);
            expect(html).toContain(`aria-label="Save ${p.label} API key"`);
            if (p.set) {
                expect(html).toContain(`aria-label="Clear ${p.label} API key"`);
                expect(html).toContain(`data-action="clear-env" data-id="${p.key}"`);
            } else {
                expect(html).not.toContain(`aria-label="Clear ${p.label} API key"`);
            }
        }

        // Every API key input disables autocomplete and text correction and uses Hyper's .w-input class.
        const keyInputs = html.match(/<input class="w-input settings-key-field"[^>]*>/g) ?? [];
        expect(keyInputs.length).toBe(5);
        for (const tag of keyInputs) {
            expect(tag).toContain('type="password"');
            expect(tag).toContain('autocomplete="off"');
            expect(tag).toContain('autocorrect="off"');
            expect(tag).toContain('autocapitalize="none"');
            expect(tag).toContain('spellcheck="false"');
        }

        // Clean status labels (Set / Not set) replace the legacy floating em-dash separator.
        expect(html).toContain('data-status="set"');
        expect(html).toContain('data-status="unset"');
        expect(html).toContain(">Set</span>");
        expect(html).toContain(">Not set</span>");
        expect(html).not.toContain(">—</span>");

        // Save button appears before Clear in DOM order so pressing Enter saves rather than clears.
        const openaiStart = html.indexOf('data-provider="openai"');
        const openaiEnd = html.indexOf("</form>", openaiStart);
        const openaiForm = html.slice(openaiStart, openaiEnd);
        expect(openaiForm.indexOf('data-action="save-env"')).toBeLessThan(openaiForm.indexOf('data-action="clear-env"'));

        // Subscription sections share the same .w-card framing and .w-dot status indicators.
        expect(html).toContain("Kimi coding subscription");
        expect(html).toContain("Codex (ChatGPT subscription)");
        expect(html).toContain("Claude (Claude Code subscription)");
        expect(html).toContain('data-action="kimi-login"');
        expect(html).toContain('data-action="codex-login"');
        expect(html).toContain('data-action="claude-manage"');
    });

    test("POST /settings/env saves, preserves on empty Save, clears on clear=1, and rejects disallowed keys", async () => {
        const ctx = await mkTestCtx();
        ctx.env.OPENAI_API_KEY = "sk-existing";
        const saved: Array<Record<string, string>> = [];
        ctx.state.registry.settings.saveEnv = async (_c: Context, _s: Session | null, o: { entries: Record<string, string> }) => {
            saved.push(o.entries);
        };

        // Saving an empty or whitespace-only value without clear=1 must be a no-op and preserve the existing key.
        for (const emptyValue of ["", "   "]) {
            const emptyForm = new FormData();
            emptyForm.set("key", "OPENAI_API_KEY");
            emptyForm.set("value", emptyValue);
            const emptyRes = await ctx.fns.procs.http.dispatch({ method: "POST", url: "/settings/env", body: emptyForm });
            expect(emptyRes.status).toBe(303);
            expect(emptyRes.headers.get("location")).toBe("/settings");
        }
        expect(saved.length).toBe(0);
        expect(ctx.env.OPENAI_API_KEY).toBe("sk-existing");

        const saveForm = new FormData();
        saveForm.set("key", "OPENAI_API_KEY");
        saveForm.set("value", "sk-new-value");
        const saveRes = await ctx.fns.procs.http.dispatch({ method: "POST", url: "/settings/env", body: saveForm });
        expect(saveRes.status).toBe(303);
        expect(saveRes.headers.get("location")).toBe("/settings");
        expect(saved[0]).toEqual({ OPENAI_API_KEY: "sk-new-value" });

        // Clicking Clear clears the entry even if the text input still holds characters.
        const clearForm = new FormData();
        clearForm.set("key", "OPENAI_API_KEY");
        clearForm.set("value", "ignored-text");
        clearForm.set("clear", "1");
        const clearRes = await ctx.fns.procs.http.dispatch({ method: "POST", url: "/settings/env", body: clearForm });
        expect(clearRes.status).toBe(303);
        expect(saved[1]).toEqual({ OPENAI_API_KEY: "" });

        const badForm = new FormData();
        badForm.set("value", "no-key");
        const badRes = await ctx.fns.procs.http.dispatch({ method: "POST", url: "/settings/env", body: badForm });
        expect(badRes.status).toBe(400);

        // Arbitrary env variables and malformed keys are rejected with 400 and never reach saveEnv.
        for (const disallowedKey of ["PATH", "NODE_OPTIONS", "HYPER_OAUTH_ENCRYPTION_KEY", "bad-key"]) {
            const disallowedForm = new FormData();
            disallowedForm.set("key", disallowedKey);
            disallowedForm.set("value", "injected");
            const disallowedRes = await ctx.fns.procs.http.dispatch({ method: "POST", url: "/settings/env", body: disallowedForm });
            expect(disallowedRes.status).toBe(400);
        }
        expect(saved.length).toBe(2);
    });

    test("GET /settings blocks non-http(s) OAuth verification URLs and renders valid https URLs", async () => {
        const ctx = await mkTestCtx();

        // Non-http(s) URLs must never be rendered into href.
        (ctx.state as { settings?: Record<string, unknown> }).settings = {
            kimi: {
                status: "pending",
                verificationUri: "javascript:alert(1)",
                userCode: "KIMI-1234",
            },
            codex: {
                status: "pending",
                verificationUri: "data:text/html,<script>alert(1)</script>",
                verificationUriComplete: "/relative/path",
                userCode: "CODEX-5678",
            },
        };
        const blockedRes = await ctx.fns.procs.http.dispatch({ url: "/settings" });
        expect(blockedRes.status).toBe(200);
        const blockedHtml = await blockedRes.text();
        expect(blockedHtml).toContain("KIMI-1234");
        expect(blockedHtml).toContain("CODEX-5678");
        expect(blockedHtml).not.toContain("javascript:");
        expect(blockedHtml).not.toContain("data:text/html");
        expect(blockedHtml).not.toContain('href="/relative/path"');

        // Valid https URL renders normally, and unsafe verificationUriComplete falls back to safe verificationUri.
        (ctx.state as { settings?: Record<string, unknown> }).settings = {
            kimi: {
                status: "pending",
                verificationUri: "https://auth.kimi.com/device",
                verificationUriComplete: "javascript:alert(1)",
                userCode: "SAFE-9999",
            },
        };
        const safeRes = await ctx.fns.procs.http.dispatch({ url: "/settings" });
        expect(safeRes.status).toBe(200);
        const safeHtml = await safeRes.text();
        expect(safeHtml).toContain('href="https://auth.kimi.com/device"');
        expect(safeHtml).not.toContain("javascript:");
    });
});
