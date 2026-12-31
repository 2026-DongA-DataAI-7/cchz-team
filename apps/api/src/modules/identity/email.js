export function emailOK(value) {
  if (typeof value !== "string" || value.length > 254) return false;
  const [name, domain, ...rest] = value.split("@");
  if (
    rest.length ||
    !name ||
    name.length > 64 ||
    !domain ||
    /^\.|\.$|\.\./.test(name) ||
    !/^[-a-z0-9.!#$%&'*+/=?^_\x60{|}~]+$/i.test(name)
  )
    return false;
  const parts = domain.split(".");
  return (
    parts.length > 1 &&
    /^[a-z]{2,63}$/i.test(parts.at(-1)) &&
    parts.every((x) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(x))
  );
}
