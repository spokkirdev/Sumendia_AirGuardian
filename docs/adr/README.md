# Decisiones de arquitectura (ADR)

Cada archivo recoge **una** decisión importante: el contexto, lo que se decidió, las alternativas y sus consecuencias. Sirven para que quien llegue después sepa *por qué* el proyecto es como es antes de cambiarlo. Si una decisión se revisa, no se borra su ADR: se escribe uno nuevo que la sustituye y se marca el antiguo como «Sustituida por …».

| # | Decisión | Estado |
|---|---|---|
| [0001](0001-web-estatica-sin-bundler.md) | Web estática con módulos ES nativos, sin bundler ni npm | Aceptada |
| [0002](0002-arbol-exportado-y-contrato-versionado.md) | El árbol se entrena en Python y se evalúa en el navegador, con un contrato versionado | Aceptada |
| [0003](0003-sin-terceros-y-csp.md) | Ninguna petición a terceros, con CSP estricta | Aceptada |
| [0004](0004-calidad-adaptable.md) | Calidad gráfica adaptable en lugar de un único nivel | Aceptada |
| [0005](0005-compilacion-con-huellas-y-sin-conexion.md) | Compilación con huellas de contenido y service worker solo en la versión publicada | Aceptada |
| [0006](0006-progreso-solo-local.md) | El progreso del jugador se guarda solo en el navegador | Aceptada |
| [0007](0007-laboratorio-en-modulos.md) | El laboratorio se divide en módulos con estado único y dependencias por parámetro | Aceptada |

Plantilla: `Contexto` · `Decisión` · `Alternativas descartadas` · `Consecuencias`.
