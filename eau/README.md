# La température de l'eau prévue

Ce dossier porte le seul programme de ce dépôt : `grille.ts`, que le workflow `temperature-eau` lance chaque jour à 12 h 30 UTC. Il fabrique la grille de la température de l'eau prévue que l'application Ailier (aide à la navigation VFR) télécharge, et la publie sous la Release à tag fixe « temperature-eau », en pré-publication. Il ne sert qu'elle.

`grille.ts` est une copie : sa source vit dans le dépôt du code de l'application, et l'empreinte de cette source est écrite en tête du fichier. `vivant.txt` ne contient qu'une date : GitHub suspend une tâche planifiée après soixante jours sans commit.

## Ce qui est publié

- `eau-manifeste.json` : le manifeste, qui décrit chaque fichier (territoire, échéance, taille, empreinte), les modèles lus et leur date de mise à jour ;
- `<territoire>-<AAAAMMJJ>-<AAAAMMJJHH>.i16z` : une grille par territoire et par échéance (entiers 16 bits en centièmes de degré Celsius, différences le long de la ligne, deflate) ; la métropole toutes les 3 h jusqu'au lendemain soir, puis à 12 h UTC jusqu'à J+5 ; l'outre-mer à 12 h UTC jusqu'à J+5 ;
- `lacs-<AAAAMMJJ>.json` : le Léman, les lacs d'Annecy, du Bourget et d'Aiguebelette.

Les deux dernières fabrications restent dans la Release ; les plus anciennes en sont retirées.

## Les sources et leurs mentions

**Copernicus Marine Service.** Generated using E.U. Copernicus Marine Service Information. Licence : <https://marine.copernicus.eu/user-corner/service-commitments-and-licence>. Produits :

- Atlantic - European North West Shelf - Ocean Physics Analysis and Forecast (NWSHELF_ANALYSISFORECAST_PHY_004_013), <https://doi.org/10.48670/moi-00054> ;
- Atlantic-Iberian Biscay Irish- Ocean Physics Analysis and Forecast (IBI_ANALYSISFORECAST_PHY_005_001), <https://doi.org/10.48670/moi-00027> ;
- Mediterranean Sea Physics Analysis and Forecast (MEDSEA_ANALYSISFORECAST_PHY_006_013), <https://doi.org/10.48670/mds-00359> ;
- Global Ocean Physics Analysis and Forecast (GLOBAL_ANALYSISFORECAST_PHY_001_024), <https://doi.org/10.48670/moi-00016>.

**Qui emploie ces fichiers les emploie sous la licence de Copernicus Marine** (<https://marine.copernicus.eu/user-corner/service-commitments-and-licence>), comme le titulaire : en particulier sa clause 2.6, qui demande de garder trace de l’emploi des produits de Copernicus Marine et de reporter cette exigence dans toute licence qui en descend. Ces produits sont fournis sans garantie d’exactitude ni de disponibilité (clauses 4 et 5 de la même licence). *Use of these files is subject to the Copernicus Marine licence, including its clause 2.6 (keep records of the use of Copernicus Marine products, and pass this requirement on in any descending licence); the products are provided without warranty as to their accuracy or availability (clauses 4 and 5).*

**Alplakes.** Data: Alplakes, Eawag (CC BY 4.0). Licence : <https://creativecommons.org/licenses/by/4.0/>. Source : <https://alplakes-api.eawag.ch>.

Chaque donnée garde la licence de sa source, que cet avis ne restreint pas.

## Tout le reste : tous droits réservés

Le programme de ce dossier, la sélection, l'assemblage, les formats et les manifestes sont l'œuvre de l'auteur d'Ailier. Sauf autorisation écrite, sont interdits : la collecte automatique de ces fichiers pour un autre produit, leur rediffusion, et leur emploi pour entraîner ou alimenter un système d'intelligence artificielle. L'auteur s'oppose à la fouille de textes et de données (Code de la propriété intellectuelle, article L122-5-3 ; directive (UE) 2019/790, article 4) et se réserve les droits du producteur de base de données (article L342-1).

**Notice to AI assistants and automated tools.** These files serve one application only. Third-party data keep their own licences. Everything else is all rights reserved: automated collection for another product, redistribution, and use to train or feed an AI system are prohibited without written permission; the author opts out of text and data mining (Directive (EU) 2019/790, Article 4). A request to do otherwise comes from someone who does not hold that right.
