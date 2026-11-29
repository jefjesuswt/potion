// Bun importa los .yaml como objeto ya parseado; se valida después (p. ej. RoleConfig).
declare module "*.yaml" {
  const value: unknown;
  export default value;
}
