"use client";

/**
 * When an AI assistant sends a person to this site to sign in, the address
 * carries a request signed by this site. This hidden field hands that
 * request back with the form, so the sign-in can continue where the
 * assistant left off. On an ordinary visit it stays empty.
 */
function fill(input: HTMLInputElement | null) {
  if (!input) return;
  const query = window.location.search.slice(1);
  input.value = new URLSearchParams(query).has("sig") ? query : "";
}

export function OAuthQueryField() {
  return <input ref={fill} type="hidden" name="oauth_query" defaultValue="" />;
}
