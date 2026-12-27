# Reglas de acceso a endpoints adicionales (ruleset)

## Qué es

El chamber deja salir **sólo a GitHub** (SPEC 001, [ADR-005](../docs/architecture/005_red_y_allowlist.md)). Hay exámenes donde el alumno tiene que desarrollar contra una API que provee el profesor: un servicio interno de la facultad, un mock de una API real, un servicio de datos para la práctica.

El **ruleset** es el conjunto de destinos que, además de GitHub, el alumno puede consultar en una sesión. Se declara por auspicio, se aplica en el contenedor y se audita.

La spec completa está en [`007_ruleset_de_endpoints`](docs/specs/007_ruleset_de_endpoints.md) (chamber).

## Cómo se declara

Al crear un auspicio, el profesor agrega reglas de acceso:

```json
{
  "host": "api.um.edu.ar",
  "prefijo_camino": "/v2",
  "prefijo_secreto": "um-",
  "descripcion": "API de ejercicios del curso"
}
```

| campo             | obligatorio | qué hace                                                                                                                |
| ----------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| `host`            | sí          | El dominio que se habilita. El filtro es **por nombre de host**, nunca por IP (los CDNs comparten rangos: ver ADR-005). |
| `prefijo_camino`  | no          | Acota la regla a un camino.                                                                                             |
| `prefijo_secreto` | no          | Texto que el daemon **redacta** en el keylog (para el token de esa API).                                                |
| `descripcion`     | no          | Para que el profesor se ubique.                                                                                         |

El ruleset viaja al chamber en el mensaje `autenticado` y se puede cambiar con el examen en curso, con el mensaje `reglaset`.

## Qué se garantiza

- Las reglas base de GitHub **no se tocan**: el ruleset agrega, nunca reemplaza.
- El chamber aplica el ruleset **antes de levantar el contenedor**, así que desde el primer momento la red es la que corresponde.
- Todo acceso a un destino habilitado queda registrado (host, camino, momento) y el profesor lo ve en el panel.
- Un acceso a un destino no habilitado se reporta como `salida_red_bloqueada`.
- El aviso de privacidad del login le dice al alumno qué destinos tiene permitidos, sin enumerar las reglas.

## Casos borde que ya están resueltos en el diseño

- **La API está en la LAN**: el proxy resuelve el nombre y sale a la LAN; el firewall deja salir sólo al proxy y el proxy filtra por host → no se abre la LAN entera.
- **La API comparte CDN con GitHub**: irrelevante, el filtro es por host.
- **El alumno usa la API desde la terminal**: permitido y registrado.
- **El ruleset queda vacío**: sólo GitHub, como hoy.

## Lo que falta implementar

- [ ] El server: guardar el ruleset del auspicio y mandarlo en `autenticado` / `reglaset`.
- [ ] El chamber: aplicar el ruleset al generar la configuración del proxy del contenedor.
- [ ] El chamber: redactar los prefijos de secreto en el keylog.
- [ ] El chamber/server: registrar y mostrar los accesos.
- [ ] El chamber: el aviso de privacidad que menciona los destinos permitidos.
