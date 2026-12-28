# Minute

Suivi du temps par client sur iPhone. Les activités, les clients et les rapports restent sur l’appareil. Aucun compte, serveur ou abonnement n’est nécessaire.

## Prise en main

1. **Ajouter un client**. Un nom suffit. Pour un forfait, indiquez sa durée. Les options permettent de régler le mois de départ, le seuil d’alerte et le report du solde positif. Pour recharger un crédit prépayé, augmentez le crédit total de la durée achetée.
2. **Démarrer le chrono**. Avec un seul client actif, le chrono démarre directement. « Pause » suspend le travail. « Terminer » enregistre la durée. L’objet peut être saisi maintenant ou retrouvé dans « Journal » puis « À compléter ».
3. **Saisie manuelle**. Sélectionnez une date et une durée pour une activité passée. Touchez une ligne du journal pour la modifier ou la supprimer. La date de départ détermine le mois du relevé, même si une activité passe minuit.
4. **Appel**. Avant de joindre un organisme, choisissez « Chronométrer un appel » et le client concerné. Le temps passé à attendre est inclus. Revenez dans Minute pour terminer le chrono.
5. **Rapports**. Choisissez le mois et le client. Vérifiez les activités terminées, complétez les objets manquants et choisissez le détail par activité ou par jour. Relisez le PDF avant d’ouvrir la feuille de partage de l’iPhone. Le nom affiché est modifiable. Minute ne calcule aucun montant.

Le journal conserve la durée réelle à la seconde. Les soldes utilisent le temps réel, y compris le chrono en cours. Les alertes apparaissent dans l’app. Si vous choisissez un arrondi dans la fiche d’un client, il s’applique à chaque activité du rapport avant le regroupement. La signature et les options de chaque client s’appliquent aux relevés générés après une modification, y compris pour les mois passés. Conservez les PDF déjà transmis.

## Appels et interruptions

Minute laisse Téléphone comme composeur. L’app ne reçoit pas les numéros, ne lit pas les contacts ou le journal des appels et n’enregistre aucun son. Pendant son exécution, elle peut observer les connexions et les fins d’appel signalées par iOS. Un appel décroché peut alors suspendre le travail en cours. Le chrono reprend à la fin de l’appel. « Personnel » écarte l’appel et maintient la déduction. Choisir un client crée une activité distincte. Un appel en attente de décision est exclu des rapports.

- Si l’iPhone suspend Minute, un appel peut passer inaperçu. Une durée incertaine doit être confirmée. Pour réattribuer au travail le temps écoulé après une fin d’appel non détectée, cochez l’option correspondante uniquement si vous avez repris ce travail.
- Avec les activités en direct autorisées, utilisez « Pause » puis « Reprendre » sur l’écran verrouillé pour isoler une interruption. L’iPhone peut demander de vous identifier. Dans l’app, choisissez « Appel » puis « Interrompre pour un appel » pour obtenir la même attribution.
- Si l’appel est passé inaperçu, utilisez « Déduire un appel du chrono » ou ouvrez le travail terminé dans le journal puis « Déduire un appel ». Si aucun chrono ne tournait, utilisez « Ajouter un appel passé ».
- Les appels simultanés sont traités comme une seule interruption. Le temps d’un appel déjà chronométré à la main ne fait pas l’objet d’une seconde saisie automatique.

## Données

Le fichier de données est enregistré localement avec la protection des fichiers iOS et des écritures atomiques. Le chrono repose sur des horodatages. Il ne dépend pas de l’exécution continue de l’interface. Les actions de l’écran verrouillé et les appels observés sont mémorisés avant leur traitement par l’interface.

Exportez régulièrement une sauvegarde dans **Réglages** et avant une réinstallation. Ce fichier JSON est en clair. Il contient tous les clients, les objets, les durées, les appels en attente et les réglages. Gardez-le dans un espace privé. La restauration remplace les données après confirmation. Terminez tout chrono en cours avant une sauvegarde ou une restauration.

## Installation sur iPhone

Depuis les sources, exécutez d’abord les deux commandes de compilation ci-dessous. Le fichier autonome `dist/index.html` doit être présent avant de lancer Xcode.

Pour personnaliser le message d’accueil et la signature initiale, créez un fichier local `.env.local` contenant par exemple `VITE_DISPLAY_NAME=Camille` avant la compilation. Cette valeur est intégrée à l’application compilée. La signature reste modifiable dans les réglages.

Sur un Mac avec Xcode 16 ou plus récent et le SDK de l’iPhone utilisé, ouvrez `ios/Minute.xcodeproj`. Dans **Signing & Capabilities**, sélectionnez la même équipe pour les cibles **Minute** et **MinuteWidget**. Si les identifiants sont déjà pris, remplacez `fr.minute.suivi` par un identifiant unique et conservez le suffixe `.widget` pour l’extension. Choisissez le schéma **Minute**, un iPhone sous iOS 17 ou version ultérieure, puis **Run**. Aucun certificat ni compte de signature n’est fourni dans ce projet.

## Développement

L’interface React et TypeScript est embarquée dans une WKWebView locale. Le conteneur Swift gère CallKit, les activités en direct, le stockage et le partage. Les polices et bibliothèques sont incluses. Les mentions de licence sont intégrées au document compilé.

Avec Node 22.12 ou plus récent, exécutez les commandes suivantes à la racine du projet. Relancez la seconde après chaque modification de l’interface.

```sh
npm ci
npm run build
```

Ouvrez `dist/index.html` dans un navigateur moderne pour essayer le suivi hors ligne ou lancez `npm run dev` pour le développement. Le navigateur utilise son propre stockage local. Les appels automatiques et l’écran verrouillé requièrent l’application iOS. Pour transférer des données entre les versions, utilisez une sauvegarde et vérifiez la destination avant de remplacer quoi que ce soit.

### Vérifications

```sh
npm test
npx playwright install chromium webkit
npm run e2e
node --test ios/Tests/Bridge.mjs
```

Les scénarios navigateur utilisent le fichier compilé. Pour utiliser un Chrome déjà installé, définissez la variable `CHROME_BIN` avec le chemin de son exécutable. Le test WebKit simule les événements du conteneur natif. Le test Swift indépendant vérifie les écritures, l’ordre des événements et la reprise après interruption.

```sh
swiftc -swift-version 5 ios/App/TimeLedger.swift ios/Tests/TimeLedgerTests.swift -o dist/TimeLedgerTests
dist/TimeLedgerTests
```

Le schéma Xcode inclut un test de démarrage sur simulateur. La configuration de CI est dans `.github/workflows/ios.yml`. Sur un iPhone réel, vérifier les points suivants avant d’utiliser des données clients.

- Ouvrir le chrono, répondre à un appel, raccrocher et vérifier le temps déduit. Comparer un appel personnel et un appel attribué au second client.
- Verrouiller le téléphone, tester pause et reprise, revenir dans l’app et vérifier qu’une seule interruption apparaît. Tester aussi les activités en direct désactivées et une fermeture forcée de l’app.
- Vérifier que les activités sans objet peuvent être complétées, que les appels en attente sont signalés et que le PDF partagé depuis Fichiers correspond à l’aperçu.
- Avec des données fictives, exporter puis restaurer une sauvegarde. Relancer l’app et vérifier les soldes.


### GitHub Actions

Chaque envoi sur `main` lance les tests de l’interface sous Linux et les tests Swift et Xcode sous macOS. Le contrôle iPhone lance l’app dans le simulateur et vérifie que l’interface en français et les ressources attendues y figurent.

Après réussite, le job macOS conserve pendant sept jours l’archive `Minute-simulator`. Décompressez l’archive téléchargée, puis le fichier `Minute.app.zip` qu’elle contient. Déposez `Minute.app` dans le simulateur iOS ouvert sur le Mac. Pour un iPhone physique, utilisez les instructions de signature ci-dessus.
