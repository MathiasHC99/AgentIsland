# Runnerens kontrol før push

Gælder npm.cmd run runner:docker på advanced/docker-isolation. Den lokale Basic B-tilstand er uændret. Brug Node 24 og samme Linux-image som coding agenten (agentisland-codex:0.178.0).

## Ibrugtagning

1. Lad det aktive job nå Your QA, Stuck eller Waiting for you, før du skifter branch eller genstarter. Resultater ligger i runnerens hukommelse.
2. Kør npm.cmd test og npm.cmd run verify:docker fra eksamensprojekt. Sidstnævnte bruger Docker uden GitHub eller modelkald. Først forventes PASS, dernæst FAIL på en bevidst defekt side og til sidst Docker verification OK. Hvis imaget mangler, kør npm.cmd run docker:setup først.
3. Tag en backup af workflow 04. Importér n8n/04-collect-results.json som inaktiv kopi på Oracle. Kobl GitHub API på GitHub-noderne, inklusive Add Flagged to PR, og den eksisterende Header Auth på Fetch result. Kontrollér adressen til runneren. Behold kun én aktiv version af 04.
4. Stop den gamle, ledige runner. Kør npm.cmd run runner:docker. Den kontrollerer modellen og henter eller opretter Flagged på repoet. Opret eventuelt selv labelen Flagged i GitHub, hvis runnerens token kun må læse labels. n8n skal kunne skrive labels på issues og PR'er.
5. Aktivér den nye 04 i stedet for den gamle, og behold 01, 02b og 03. Send en ny godkendt opgave gennem systemet. Se efter Runner checks i PR og Your QA på issuet. Merging er stadig en manuel beslutning.

## Hvad bliver kørt?

Runneren afviser tomme ændringer. Den sender projektets udvalgte tekstfiler via stdin til en midlertidig Docker-container uden netværk, host-mounts eller tokens. Den benytter Node 24 uden installation af projektafhængigheder. Projektets kode køres ikke direkte på værten under Docker-kontrollen.

- node --test kører runnerens egne kontroller af bl.a. indhold, JSON, script-tags, dublerede id'er, lokale filer og JavaScript inklusive indlejrede scripts. HTML-kontrollen er en afgrænset tekstkontrol, ikke en browser.
- Lokale Node-tests i test-, tests-, spec- og __tests__-mapper og bl.a. *.test.js, *.spec.mjs køres sammen med kontrollerne. Skakprojektets board.js og rules.js udløser også den eksisterende skaktest mod den nye projektkopi. Fabrikkens egen samlede testsuite køres separat med npm test.
- Uden projekttests angiver rapporten 0 project test files. En grøn kontrol dokumenterer kun de kørte tests. Tjek fortsat fx pærens klik og farveændring eller kattens udseende i browseren.
- Docker-fejl, manglende resultater, fejlede eller oversprungne tests og timeout giver Stuck uden nyt commit eller push. En gammel PR kan derfor stadig vise den seneste succesfulde kørsel. Se fejlen på selve issuet. Testtrinnet har højst 60 sekunder inden for jobbets 30 minutter.
- Ændrede og slettede eksisterende tests eller ændringer i .github/ udløser en advarsel. Git-diff kontrolleres mod både arbejdskopien før agentens ændringer og branchens fælles udgangspunkt med main. Nye tests alene giver ikke Flagged. Direkte forslag om at skrive i .github/ blokeres og markeres på issuet. En tilladt PR med advarsel får Flagged på både PR og issue. Gennemgå markeringen manuelt, før den fjernes.
- Kontrollen er et øjebliksbillede før push. Manuelle ændringer på GitHub efter kørslen kræver ny kontrol. Ingen automatisk godkendelse eller merge.

## Demonstration

Kør verify:docker for at vise en gyldig og en defekt HTML-side. Kør node --test tests/advanced.test.mjs tests/n8n-factory.test.mjs for at demonstrere grænsetilfælde med lokale testdata. En live-test af Flagged kan udføres ved at tilføje en lille Node-test til en testopgave og derefter bede agenten om at ændre den eksisterende test på samme branch. Kontrollér både PR-teksten og labels.
