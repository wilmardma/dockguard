import { test } from 'node:test'
import assert from 'node:assert/strict'
import { translate } from '../src/i18n.ts'

test('translates known interface and analysis messages in both languages', () => {
  assert.equal(translate('es', 'WORKSPACE'), 'ESPACIO DE TRABAJO')
  assert.equal(translate('es', 'Resultados del análisis'), 'Resultados del análisis')
  assert.equal(translate('en', 'Resultados del análisis'), 'Analysis results')
  assert.equal(translate('en', 'No se encontró FROM'), 'FROM not found')
})

test('preserves dynamic technical identifiers and unknown diagnostics', () => {
  assert.equal(translate('en', 'Fija alpine:3.24 por digest para obtener builds reproducibles; actualízalo periódicamente.'), 'Pin alpine:3.24 by digest for reproducible builds; update it periodically.')
  assert.equal(translate('en', 'Trivy no pudo analizar la imagen: custom error 42'), 'Trivy could not scan the image: custom error 42')
  assert.equal(translate('en', 'Unrecognized API failure: raw detail'), 'Unrecognized API failure: raw detail')
  assert.equal(translate('en', 'constructor'), 'constructor')
  assert.equal(translate('es', 'HIGH'), 'ALTA')
  assert.equal(translate('en', 'Docker Scout no pudo analizar la imagen: revisa la instalación y la autenticación.'), 'Docker Scout could not scan the image: check the installation and authentication.')
  assert.equal(translate('en', 'El proyecto src/A.csproj no contiene XML válido.'), 'Project src/A.csproj does not contain valid XML.')
})
