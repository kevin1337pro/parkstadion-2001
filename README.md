# Parkstadion Gelsenkirchen · 2000/01

[**Rundgang starten**](https://kevin1337pro.github.io/parkstadion-2001/) · [Stellplätze](https://kevin1337pro.github.io/parkstadion-2001/#autos) · [Foyer](https://kevin1337pro.github.io/parkstadion-2001/#foyer) · [Stehplatz Nord](https://kevin1337pro.github.io/parkstadion-2001/#stehplatz-nord) · [Nordkurve](https://kevin1337pro.github.io/parkstadion-2001/#nordkurve) · [Gesamtansicht](https://kevin1337pro.github.io/parkstadion-2001/#stadion)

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

Westportal, Foyer, Fahrzeuge und Umgebung werden zuerst geladen. Während du dich dort umsiehst, kommen Innenraum und Publikum hinzu. Wenn du bereits eine Perspektive im Stadion auswählst, öffnet sie sich automatisch, sobald sie bereit ist. Tippe auf die kleine Fortschrittsanzeige, um den Wechsel abzubrechen.

| Modellpakete beim ersten Aufruf | Bis zum Westportal | Insgesamt |
| --- | ---: | ---: |
| Automatische Handyansicht mit dem bisherigen Texturbudget von 1024 Pixeln | 31,2 MB | 71,0 MB |
| Vollständige Originaldaten | 72,6 MB | 145,9 MB |

Die Werte umfassen die Modellpakete ohne Startbild, Programm und Ton. Geprüfte Pakete können im Browserspeicher wiederverwendet werden. Die Seite benötigt WebGL 2 und bezieht alle Inhalte vom selben Server. Ton lädt erst beim Einschalten.

Die [Ansicht mit Originaltexturen](https://kevin1337pro.github.io/parkstadion-2001/?texturen=4k) verwendet auch auf dem Handy die vorhandenen 4K-Texturen. Sie benötigt viel Grafikspeicher. In der automatischen Handyansicht liefert der Server die zuvor beim Öffnen im Browser berechneten Texturgrößen als verlustfreie WebP- und PNG-Dateien. Die Originaldaten bleiben erhalten. Die Kamera speichert in beiden Modi PNGs in 3840 × 2160.

Auf dem Handy bleibt die Auflösung während der laufenden Zuschaueranimation auch beim Wischen konstant. In den zehn Perspektiven und an den 19 Standorten des Rundblicks zeichnet der Browser gleichartig beleuchtete Bauteile gemeinsam. Bei einem Kamerasprung überträgt er für die Zuschauer nur die endgültige Platzbelegung der geänderten Bereiche. Die Flutlichtmasten behalten ihre Schattenkarten beim Wechsel zwischen Fern- und Nahansicht. Ein Wechsel der Beleuchtung oder der sichtbaren Modellebenen aktualisiert die Schatten.

Am Stehplatz Nord teilen sich die Zuschauer in der Nähe einen Puffer für ihre Bewegungen. Die Prüfung am Bildrand berücksichtigt den Bewegungsspielraum von Kopf, Rumpf, Armen und Schals. Bei den Bäumen prüft der Rundgang kleinere Gruppen. Auch die Westfassade kann Bauteile verdecken, wenn man aus der Kurve Richtung Eingang schaut. Die Entfernung für den Wechsel der Zuschauermodelle bleibt bei 17 Metern.

Die 43 Fahnen, ihre Stangen und die Zaunbanner bewegen sich nach demselben Stoffmodell in allen Ansichten. Ein Web Worker berechnet ihre Bewegungen parallel zur Kamerasteuerung. Wenn der Browser diese Funktion blockiert, übernimmt der Hauptthread die Berechnung. Für den Blick von oben prüft der Rundgang, welche Zuschauer vollständig unter dem Westdach verborgen sind. Am Westportal spart er sich das Zeichnen von Zuschauern, Fahnen und Bauteilen, die komplett hinter der geschlossenen Fassade liegen. Die Stadionzeit und der Ton laufen beim Wechsel weiter.

## Entwicklung

GitHub Pages veröffentlicht den Ordner `docs` von `main`. Zum lokalen Test aus dem Repository heraus `python3 -m http.server 8000 --directory docs` starten und [localhost](http://localhost:8000/) öffnen.

Der Quellcode des Rundgangs liegt in `viewer`. Für einen neuen Build mit Node.js im Ordner `viewer` zunächst `npm ci` und dann `npm run build` ausführen. Das Skript setzt die GLB-Daten aus den mitgelieferten Paketen in `docs` zusammen und aktualisiert die Webfassung. Die mitgelieferten Pakete und die Zuordnung in `docs/packs.json` sind die Eingabedaten des Builds. Jeder Build prüft per vollständigem Bytevergleich, ob sich die ursprünglichen GLB-Dateien aus den neuen Paketen wiederherstellen lassen. Die Mobiltexturen werden in einem separaten Satz ausgeliefert. Bei Änderungen an den Originaltexturen müssen auch die betroffenen Mobilvarianten aktualisiert werden.

Die Darstellung verwendet [Three.js](docs/THREE-LICENSE.txt).
