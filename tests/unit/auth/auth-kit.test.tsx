import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuthButton, AuthField, AuthNotice, PasswordRules, passwordMeetsPolicy, sentence } from "@/components/auth/AuthKit";
import { newPasswordField } from "@/validation/auth";

describe("sentence()", () => {
  it("turns the server's lower-case messages into sentences", () => {
    expect(sentence("too many attempts, try again later")).toBe("Too many attempts, try again later.");
    expect(sentence("Already a sentence.")).toBe("Already a sentence.");
  });
  it("falls back to a plain message when there is nothing to show", () => {
    expect(sentence(undefined)).toBe("Something went wrong. Try again.");
    expect(sentence("   ")).toBe("Something went wrong. Try again.");
  });
});

describe("password checklist agrees with the server's rule", () => {
  const samples = ["", "short1A", "alllowercase123", "ALLUPPERCASE123", "NoDigitsHereAtAll", "Abcdefghij12", "Abcdefghijk1", "A1" + "b".repeat(10), "Correct-Horse-9-Battery"];
  for (const v of samples) {
    it(`"${v}"`, () => expect(passwordMeetsPolicy(v)).toBe(newPasswordField.safeParse(v).success));
  }
  it("marks each requirement as done or still needed, in words (not colour alone)", () => {
    const html = renderToString(<PasswordRules value="abcdefghijkl" />);
    expect(html).toContain("Done: ");
    expect(html).toContain("Still needed: ");
  });
});

describe("form pieces (server HTML)", () => {
  it("a field ties its label, hint and error to the input", () => {
    const html = renderToString(<AuthField label="Email" name="email" value="" onChange={() => {}} hint="We never share it" error="Enter a valid email" />);
    expect(html).toMatch(/<label[^>]*for="([^"]+)"/);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toMatch(/aria-describedby="[^"]+-hint [^"]+-error"/);
  });
  it("a password field offers a show/hide button that starts hidden", () => {
    const html = renderToString(<AuthField label="Password" type="password" name="password" value="" onChange={() => {}} />);
    expect(html).toContain('aria-label="Show password"');
    expect(html).toContain('type="password"');
  });
  it("a busy button says what it is doing, for screen readers, and stays disabled", () => {
    const html = renderToString(<AuthButton loading loadingLabel="Signing in">Sign in</AuthButton>);
    expect(html).toContain("Signing in");
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
  });
  it("an error is announced as an alert; no error renders nothing", () => {
    expect(renderToString(<AuthNotice message="Wrong email or password." attempt={1} />)).toContain('role="alert"');
    expect(renderToString(<AuthNotice message={null} attempt={0} />)).toBe("");
  });
  it("renders no inline style attributes (the site's content policy forbids them)", () => {
    const html = renderToString(<><AuthField label="P" type="password" name="p" value="x" onChange={() => {}} /><PasswordRules value="x" /><AuthButton loading>Go</AuthButton></>);
    expect(html).not.toMatch(/\sstyle="/);
  });
});
