# Parkstadion Gelsenkirchen · 2000/01

[**Rundgang starten**](https://kevin1337pro.github.io/parkstadion-2001/) · [Stellplätze](https://kevin1337pro.github.io/parkstadion-2001/#autos) · [Foyer](https://kevin1337pro.github.io/parkstadion-2001/#foyer) · [Nordkurve](https://kevin1337pro.github.io/parkstadion-2001/#nordkurve) · [Gesamtansicht](https://kevin1337pro.github.io/parkstadion-2001/#stadion)

![Das Westportal in der Abendansicht des 3D-Modells](docs/portal-906ae8fa2ca884bfe44e.jpg)

Der Rundgang beginnt auf dem Vorplatz des alten Parkstadions. Ziehen dreht den Blick, Mausrad und Zweifingergeste vergrößern den Ausschnitt. Auf dem Smartphone stehen die Kamerastandorte in der Auswahl unten.

| Taste | Funktion |
| --- | --- |
| W | Sieben Blicke auf Westportal, Fahrzeuge, Foyer und Zufahrt |
| N | Drei Nahansichten in der Nordkurve |
| L | Tageslicht und Flutlicht |
| T | Stadionton ein- oder ausschalten |
| F · P | Publikum umschalten oder Bewegung pausieren |
| K | Aktuelle Ansicht als 4K-PNG speichern |
| Esc · 0 | Rundblick verlassen oder zur Gesamtansicht zurückkehren |

Die Modellierung orientiert sich an historischen Aufnahmen und späteren Fotos der erhaltenen Westfassade. Die Fahrzeugtypen, fiktiven Kennzeichen, Inneneinrichtung und einzelne Details des Vorplatzes sind gestalterische Annäherungen. Das Publikum und die Tonkulisse sind eigens erstellte Simulationen.

## Webfassung

Beim ersten Start lädt der Browser rund 171 MB Modelldaten. Für die Darstellung ist WebGL 2 erforderlich. Die Website holt alle eigenen Inhalte vom selben Server. Ton wird erst nach dem Einschalten geladen.

GitHub Pages veröffentlicht den Ordner `docs` von `main`. Zum lokalen Test aus dem Repository heraus `python3 -m http.server 8000 --directory docs` starten und [localhost](http://localhost:8000/) öffnen.

Der Quellcode des Rundgangs liegt in `viewer`. Für einen neuen Build mit Node.js im Ordner `viewer` zunächst `npm ci` und dann `npm run build` ausführen. Das Skript setzt die GLB-Daten aus den mitgelieferten Paketen in `docs` zusammen und aktualisiert die Webfassung. Die mitgelieferten Pakete sind die Eingabedaten des Builds.

Die Darstellung verwendet [Three.js](docs/THREE-LICENSE.txt).
