import { session } from 'electron'

/**
 * Partition en mémoire dédiée aux appels sortants du main (fournisseurs IA) : aucun cookie ni
 * cache partagé avec la session du renderer, aucun gestionnaire `webRequest` de l'application.
 */
const OUTBOUND_PARTITION = 'outbound-http'

/**
 * `fetch` passant par la pile réseau Chromium plutôt que par celle de Node (undici).
 * Contrairement au `fetch` global de Node, elle applique la configuration proxy du système
 * (proxy Windows, script PAC/WPAD des VPN d'entreprise) et le magasin de certificats Windows
 * (inspection TLS par un proxy d'entreprise). À n'appeler qu'une fois l'application prête.
 */
export const outboundFetch: typeof fetch = (input, init) => {
  const target = input instanceof URL ? input.toString() : input
  return session.fromPartition(OUTBOUND_PARTITION).fetch(target, init)
}
