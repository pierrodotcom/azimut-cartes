# azimut-cartes

Les cartes hors ligne d'**Azimut**, application de navigation VFR, publiées
en *Releases* de ce dépôt pour que l'application les télécharge d'un appui
depuis sa Bibliothèque. Ce dépôt ne contient aucun code : seulement les
paquets, et le manifeste qui les décrit (`manifest.json`, joint à chaque
Release).

## Les paquets

| Fichier | Contenu | Source et licence |
|---|---|---|
| `fond-france.pmtiles` | Le fond de carte vectoriel : mer, lacs, cours d'eau, villes, forêts, routes, voies ferrées, lignes à haute tension, éoliennes, frontières, noms des lieux. Zooms 5 à 13. | © contributeurs OpenStreetMap, licence [ODbL](https://www.openstreetmap.org/copyright) ; côtes fermées par [osmdata.de](https://osmdata.openstreetmap.de/) |
| `relief-france.pmtiles` | Le relief en terrain-RGB (une altitude par pixel), que l'application teinte et estompe elle-même. Zooms 5 à 10. | Copernicus DEM GLO-90 — © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved |

Le format est [PMTiles](https://github.com/protomaps/PMTiles) : un seul
fichier, lu par plages, sans serveur.

## Le manifeste

`manifest.json` liste les paquets de la Release : identifiant, fichier,
titre, taille en octets, empreinte SHA-256, licence. L'application lit
celui de la dernière Release (`releases/latest/download/manifest.json`)
pour savoir s'il y a du nouveau.

Les données aéronautiques (espaces, terrains, radionavigation) ne sont
PAS ici : elles viennent du SIA et sont embarquées dans l'application.
