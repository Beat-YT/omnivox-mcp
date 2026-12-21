# DocMessageCollege

## POST /Mobl/DocMessageCollege/GetDefaultModel

Returns official college documents (admissions letters, enrollment confirmations, etc.).

**Body:** `{}`

**Response:**
```
NombreDocuments     number
NombreMessages      number
NombreContrats      number
NombreTotal         number

ListeDocumentsMessages
  ListeDocuments[]
    IDDocument          string     GUID
    Titre               string
    NomDocument         string     filename
    Extention           string     e.g. "pdf"
    ContentType         string     e.g. "application/pdf"
    TailleOctet         number     can be smaller than the downloaded file (observed)
    Description         string
    Commentaire         null
    Provenance          number
    TypeDocument        number     0 observed; 2 = secured document
    PathFichier         null
    EstConsulte         boolean
    EstObligatoire      boolean
    DateCreation        number     epoch ms
    DateDerniereModif   number
    DateDebut           number
    DateFin             number     -62135596800000 = no expiry
    DateConsultation    number
  ListeContrats[]        same fields as ListeDocuments
  ListeRapportsTache[]   same fields as ListeDocuments
  ListeMessages[]
    IDMessage           number
    IDAbsence           number     set when the message is attached to a class cancellation
    Titre               string
    Description         string     message text, can contain HTML
    DateDebut           number
    DateFin             number
    EstConsulte         boolean
    DateConsultation    number
  ListeMessageVocaux[]
    VraiIDMessageVocal  string
    NomFichierVocal     string
    DureeSecondes       number
    Titre               string
    Description         string
    DateDebut           number
    DateFin             number
    EstConsulte         boolean
    DateConsultation    number
```

The field types of `ListeMessages` and `ListeMessageVocaux` are unconfirmed.

### Mandatory documents

A document with `EstObligatoire` true and `EstConsulte` false makes the app show `ErrorPage.DocumentCollegeBlock`. The page is reached in two ways: from `NaviguerPage` in any model response, or from the document list returned by `/Mobl/App/CheckInterceptions`, which the app requests for this purpose when its last check without a blocking document is more than an hour old.

The page lists the unread mandatory documents and opens each one with `GetContenuDocument`. Its continue button is enabled 5 seconds after the last tap once every listed document has been tapped; the app does not verify that the files were loaded.

---

## GET /Mobl/DocMessageCollege/GetContenuDocument

Downloads a document file.

**Query params:**
```
idDocument      string     IDDocument
extension       string     Extention
nomFichier      string     NomDocument
typeDocument    number     TypeDocument
```

**Response:** binary file.

The app opens this URL in the native document viewer, through `/Mobl/Login/AutoLogin`. The endpoint also answers a direct request that carries the session cookies (observed).

The app makes no separate call to mark a document as read. The server presumably sets `EstConsulte` and `DateConsultation` when the file is requested; this is unconfirmed.

---

## POST /Mobl/DocMessageCollege/GetTeleversementSecuriseModel

Requested by the app before it opens a document whose `TypeDocument` is `2` from the documents page.

**Body:**
```
idDocument      string
extension       string
nomFichier      string
typeDocument    string
titre           string
taille          string
```

**Response:**
```
IDDocument      string
Extension       string
NomFichier      string
TypeDocument    number
Titre           string
Taille          number
```

---

## GET /Mobl/DocMessageCollege/GetContenuDocumentSecurise

Downloads a secured document.

**Query params:**
```
idDocument      string
extension       string
nomFichier      string
typeDocument    number
t               string     access tokens, as "<access code>=<token>&" for each stored code
```

The tokens are the ones the app stores after an access code is entered and sends in the `X-T` header of its other requests.

---

## GET /Mobl/DocMessageCollege/GetContenuMessageVocal

Downloads the audio of a voice message.

**Query params:**
```
idMessage     string     VraiIDMessageVocal
nomFichier    string     NomFichierVocal
```

---

## POST /Mobl/DocMessageCollege/SetMessageTexteConsulte

Marks text messages as read. The app calls it for the unread messages that have scrolled into view.

**Body:**
```
ids    number[]     IDMessage values
```
