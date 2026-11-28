import "dotenv/config"
import express from "express"
import * as sdk from "microsoft-cognitiveservices-speech-sdk"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

//Lectura de .env
const { SPEECH_ENDPOINT, SPEECH_KEY, SPEECH_VOICE, PORT } = process.env

if (!SPEECH_ENDPOINT || !SPEECH_KEY){
  console.error("Faltan definir parámetros de Foundry AI, verifique .env")
  process.exit(1)
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CARPETA_SALIDAS = path.join(__dirname, "salidas")
const MAX_CARACTERES = 3000

//Voces disponibles en la UI
const VOCES = [
  { id: "es-PE-CamilaNeural", nombre: "Camila (Perú, mujer)" },
  { id: "es-PE-AlexNeural", nombre: "Alex (Perú, hombre)" },
  { id: "es-ES-XimenaNeural", nombre: "Ximena (España, mujer)" },
  { id: "es-ES-AlvaroNeural", nombre: "Álvaro (España, hombre)" },
  { id: "es-MX-DaliaNeural", nombre: "Dalia (México, mujer)" },
  { id: "es-MX-JorgeNeural", nombre: "Jorge (México, hombre)" },
  { id: "en-US-JennyNeural", nombre: "Jenny (EE. UU., mujer)" },
  { id: "en-US-GuyNeural", nombre: "Guy (EE. UU., hombre)" }
]
const VOZ_DEFECTO = SPEECH_VOICE || "es-ES-XimenaNeural"

if (!fs.existsSync(CARPETA_SALIDAS)) fs.mkdirSync(CARPETA_SALIDAS)

//Sintetiza el texto y devuelve el audio WAV en memoria
function sintetizar(texto, voz){
  return new Promise((resolve, reject) => {
    const speechConfig = sdk.SpeechConfig.fromEndpoint(
      new URL(SPEECH_ENDPOINT), SPEECH_KEY
    )
    speechConfig.speechSynthesisVoiceName = voz
    //WAV PCM 16 kHz, 16 bits, mono (con cabecera RIFF)
    speechConfig.speechSynthesisOutputFormat =
      sdk.SpeechSynthesisOutputFormat.Riff16Khz16BitMonoPcm

    //null = no reproducir en parlantes, solo devolver el audio
    const synthesizer = new sdk.SpeechSynthesizer(speechConfig, null)

    synthesizer.speakTextAsync(texto, (result) => {
      synthesizer.close()
      if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted){
        resolve(Buffer.from(result.audioData))
      }else{
        reject(new Error(result.errorDetails || "No se pudo generar el audio"))
      }
    }, (error) => {
      synthesizer.close()
      reject(new Error(String(error)))
    })
  })
}

const app = express()
app.use(express.json({ limit: "100kb" }))
app.use(express.static(path.join(__dirname, "public")))

//Lista de voces
app.get("/api/voces", (_req, res) => {
  res.json({ voces: VOCES, defecto: VOZ_DEFECTO })
})

//Texto => WAV
app.post("/api/sintetizar", async (req, res) => {
  const texto = String(req.body?.texto ?? "").trim()
  const voz = String(req.body?.voz ?? VOZ_DEFECTO)

  if (!texto){
    return res.status(400).json({ error: "Escribe un texto para generar el audio" })
  }
  if (texto.length > MAX_CARACTERES){
    return res.status(400).json({ error: `El texto supera los ${MAX_CARACTERES} caracteres` })
  }
  if (!VOCES.some((v) => v.id === voz)){
    return res.status(400).json({ error: "Voz no válida" })
  }

  try{
    const audio = await sintetizar(texto, voz)

    //Guardamos una copia en /salidas
    const fecha = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)
    const nombre = `audio-${fecha}.wav`
    fs.writeFileSync(path.join(CARPETA_SALIDAS, nombre), audio)
    console.log(`Audio generado: salidas/${nombre} (${voz})`)

    res.set({
      "Content-Type": "audio/wav",
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "X-Nombre-Archivo": nombre
    })
    res.send(audio)
  }catch(error){
    console.error("Error en el servicio:", error.message)
    res.status(500).json({ error: error.message })
  }
})

const puerto = Number(PORT) || 3000
app.listen(puerto, () => {
  console.log(`UI lista en http://localhost:${puerto}`)
})
