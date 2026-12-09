# Checklist de validation en conditions réelles

À parcourir dans l'application lancée (`npm run build` puis `npm run start`, ou le raccourci Windows). Chaque point a un résultat attendu : coche-le seulement s'il est conforme. Si un point échoue, note ce que tu observes.

## Heure limite et rappels

- [ ] Créer une tâche « aujourd'hui » avec une heure limite dans environ 2 h : l'heure apparaît dans la carte et dans la liste.
- [ ] Une tâche avec heure passée apparaît « en retard » sans recharger l'appli (attendre une minute).
- [ ] Réglages → « Rappels de tâches » activé. Au passage de l'heure suivante, une notification Windows apparaît et liste les tâches à finir (au plus 3).
- [ ] Cliquer sur la notification : la fenêtre revient au premier plan sur la tâche concernée dans le planning.
- [ ] Pendant un partage d'écran dans Teams : aucune notification n'apparaît à l'heure suivante.

## Collage depuis Excel

- [ ] Sélectionner un tableau de 3 colonnes et 3 lignes dans Excel, le copier, le coller dans une note : le résultat est un tableau avec ses colonnes, pas des lignes de texte.
- [ ] Coller le même tableau dans l'inbox : la source se crée et l'analyse produit des tâches ou faits qui gardent les données.

## Import `.xlsx` et `.csv`

- [ ] Glisser un `.xlsx` à 2 feuilles dans l'inbox : une section par feuille, avec ses tableaux.
- [ ] Glisser un `.csv` point-virgule (export Excel français) : le tableau a les bonnes colonnes, les accents sont corrects.

## Import `.pptx`

- [ ] Glisser une présentation PowerPoint dans l'inbox : une section par diapositive, dans l'ordre du diaporama, avec les titres, les tableaux et les notes de l'orateur.
- [ ] Une diapositive masquée apparaît avec la mention « (masquée) ».
- [ ] Un e-mail avec un `.pptx` joint : le texte de la présentation est retrouvé dans la pièce jointe.

## Analyse d'image

- [ ] Réglages → « Analyse des images par l'IA » désactivé (par défaut). Importer une capture d'un tableau, lancer l'analyse : un message explique que l'analyse des images est désactivée. Aucun résultat vide silencieux.
- [ ] Activer le réglage, relancer l'analyse de la même source : une proposition apparaît et reprend les données du tableau.

## Reformatage par l'IA

- [ ] Ouvrir une note avec plusieurs idées en vrac, cliquer « Reformater avec l'IA » : une proposition apparaît en diff, la note enregistrée n'a pas encore changé.
- [ ] « Rejeter » : le brouillon reste identique.
- [ ] « Appliquer au brouillon » puis enregistrer : la note est mise à jour.
- [ ] Même test depuis « Consigner un fait » dans un projet (bouton « Reformater avec l'IA » sous le contenu).

## Bannière et README

- [ ] Ouvrir le README sur GitHub : la bannière s'affiche correctement (fond clair, cadre dégradé, texte lisible).
- [ ] Le lien « Démarrage rapide » mène à une section qui décrit les trois options.

## Documentation

- [ ] Historique d'une page de documentation : ouvrir « Historique », vérifier que la version affichée et son diff sont corrects.
