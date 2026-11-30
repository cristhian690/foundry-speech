import "dotenv/config"
import * as sdk from "microsoft-cognitiveservices-speech-sdk"
import readline from "node:readline"
import { spawn } from "node:child_process"

const { SPEECH_ENDPOINT, SPEECH_KEY, SPEECH_LANGUAGE, MIC_DEVICE } = process.env

//Idioma en el que hablas (origen) e idioma al que se traduce (destino)
const IDIOMA_ORIGEN = SPEECH_LANGUAGE || "es-PE"
const IDIOMA_DESTINO = "en"

if (!SPEECH_ENDPOINT || !SPEECH_KEY){
 console.error("Es necesario el endpoint y la clave, verifique .env")
 process.exit(1)
}

if(!MIC_DEVICE){
 console.error("Debe definir el input para el generador de ondas (micrófono)")
 process.exit(1)
}

//Configuración de TRADUCCIÓN (reconoce la voz y la traduce en una sola llamada)
const translationConfig = sdk.SpeechTranslationConfig.fromEndpoint(
 new URL(SPEECH_ENDPOINT), SPEECH_KEY
)
translationConfig.speechRecognitionLanguage = IDIOMA_ORIGEN
translationConfig.addTargetLanguage(IDIOMA_DESTINO)

//Formato requerido por AZURE: WAV PCM 16 Khz, 16 bits, sonido mono
const pushStream = sdk.AudioInputStream.createPushStream(
 sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1)
)

const audioConfig = sdk.AudioConfig.fromStreamInput(pushStream)
const recognizer = new sdk.TranslationRecognizer(translationConfig, audioConfig)

//Detección de audio...
const ffmpeg = spawn(
 "ffmpeg",
  [
   "-loglevel", "error",
   "-f", "dshow",
   "-i", `audio=${MIC_DEVICE}`,
   "-ar", "16000",
   "-ac", "1",
   "-f", "s16le",
   "pipe:1"
  ],
  { stdio: ["ignore", "pipe", "pipe"] }
 )

//Error en "tuberia" canal de comunicación
ffmpeg.on("error", (error) => {
 if (error.code === 'ENOENT'){
  console.error('No se encontró FFmpeg, proceda a instalarlo con: winget install Gyan.FFmpeg')
 }else{
  console.error('Error al iniciar FFmpeg, verifique versiones:', error.message)
 }
 process.exit(1)
})

//Error en el procesamiento (ej. nombre de micrófono incorrecto)
ffmpeg.stderr.on("data", (error) => {
 console.error(`FFmpeg detectó un error: ${error.toString()}`)
 console.error('Para ver tus micrófonos: ffmpeg -list_devices true -f dshow -i dummy')
})

//El proceso se ejecuta correctamente: enviamos el audio a Azure
//El SDK espera un ArrayBuffer, no un Buffer de Node
ffmpeg.stdout.on("data", (data) => {
 pushStream.write(
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
 )
})

//Continuamos con "recognizer"
let detenido = false

function detener(codigo = 0){
  if (detenido) return
  detenido = true

  console.log("\nDeteniendo...")
  ffmpeg.kill()
  pushStream.close()

  recognizer.stopContinuousRecognitionAsync(() => {
    recognizer.close()
    process.exit(codigo)
  }, () => {
    recognizer.close()
    process.exit(1)
  })
}

function limpiarLinea(){
  readline.clearLine(process.stdout, 0)
  readline.cursorTo(process.stdout, 0)
}

//Reconociendo... (texto parcial mientras hablas)
recognizer.recognizing = (_sender, e) => {
 limpiarLinea()
 //Imprimir en la consola pero sin saltos de línea
 process.stdout.write(`... ${e.result.text}`)
}

//Identificado: frase completa en ESPAÑOL + traducción al INGLÉS
recognizer.recognized = (_sender, e) => {
 if (e.result.reason === sdk.ResultReason.TranslatedSpeech){
  limpiarLinea()
  const traduccion = e.result.translations.get(IDIOMA_DESTINO)
  console.log(`[ES] ${e.result.text}`)
  console.log(`[EN] ${traduccion}\n`)
 }
}

//Cancelar
recognizer.canceled = (_sender, e) => {
 if (e.reason === sdk.CancellationReason.Error){
  console.error(`Error: ${e.errorDetails}`)
  detener(1)
  return
 }
 detener()
}

//Streaming
recognizer.startContinuousRecognitionAsync(() => {
 console.log(`Escuchando (Español => Inglés) ... habla ahora. Pulsa CTRL + C para detener\n`)
}, (error) => {
 console.error(`Error al iniciar reconocimiento: ${error}`)
 detener(1)
})

process.on("SIGINT", () => detener())
