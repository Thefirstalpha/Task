import { describe, expect, it } from 'vitest'
import {
  formatPropertyValue,
  inferPropertyType,
  normalizePropertyKey,
  normalizePropertyValue,
} from './properties'

describe('propriétés typées libres', () => {
  it('déduit le type le plus probable d’une saisie', () => {
    expect(inferPropertyType('2027-03-31')).toBe('date')
    expect(inferPropertyType('12,5')).toBe('number')
    expect(inferPropertyType('oui')).toBe('boolean')
    expect(inferPropertyType('https://exemple.fr/doc')).toBe('url')
    expect(inferPropertyType('IPAM, DHCP, DNS')).toBe('list')
    expect(inferPropertyType('Alice Martin')).toBe('text')
  })

  it('normalise la valeur selon le type, ou la refuse', () => {
    expect(normalizePropertyValue('number', '12,5')).toBe(12.5)
    expect(normalizePropertyValue('number', 'douze')).toBeNull()
    expect(normalizePropertyValue('boolean', 'Non')).toBe(false)
    expect(normalizePropertyValue('date', '2027-02-30')).toBeNull()
    expect(normalizePropertyValue('url', 'javascript:alert(1)')).toBeNull()
    expect(normalizePropertyValue('url', 'https://exemple.fr')).toBe('https://exemple.fr/')
    expect(normalizePropertyValue('list', 'IPAM; DHCP ;; DNS')).toEqual(['IPAM', 'DHCP', 'DNS'])
    expect(normalizePropertyValue('text', '   ')).toBeNull()
    expect(normalizePropertyValue('person', 'Alice')).toBe('Alice')
  })

  it('normalise la clé et affiche la valeur en français', () => {
    expect(normalizePropertyKey('  Mise   en production ')).toBe('Mise en production')
    expect(formatPropertyValue('date', '2027-03-31')).toBe('31/03/2027')
    expect(formatPropertyValue('boolean', true)).toBe('Oui')
    expect(formatPropertyValue('list', ['IPAM', 'DNS'])).toBe('IPAM, DNS')
  })
})
