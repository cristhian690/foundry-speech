import "dotenv/config"
import * as sdk from "microsoft-cognitiveservices-speech-sdk"
import fs from "node:fs"


//objetos
const fragmentos = []
let finalizado = false

function finalizar(){
  if (finalizado){ return }

  finalizado = true
  //Terminar el proceso
  recognizer.stopContinuousRecognitionAsync(() => {
    console.log("Transcripción completa")
    console.log(fragmentos.join(" ") || "No se reconoció la voz")
    recognizer.close()
  }, (err) => {
    console.error(err)
    recognizer.close()
  })
}


//Lectura de .env
const { SPEECH_ENDPOINT, SPEECH_KEY, SPEECH_LANGUAGE } = process.env

if (!SPEECH_ENDPOINT || !SPEECH_KEY){
  console.error("Faltan definir parámetros de Foundry AI")
  process.exit(1)
}

const archivo = "salida.wav"

//Validamos la existencia del archivo
if (!fs.existsSync(archivo)){
  console.error("No encontramos el archivo:", archivo)
  process.exit(1)
}

//Configuración
const speechConfig = sdk.SpeechConfig.fromEndpoint(
  new URL(SPEECH_ENDPOINT), SPEECH_KEY
)
speechConfig.speechRecognitionLanguage ="es-ES"

const audioConfig = sdk.AudioConfig.fromWavFileInput(fs.readFileSync(archivo))
const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig)

recognizer.recognized = (_sender, e) => {
  if (e.result.reason === sdk.ResultReason.RecognizedSpeech){
    console.log(e.result.text)
    fragmentos.push(e.result.text)
  }
}

recognizer.canceled = (_sender, e) => {
  if (e.result.reason === sdk.CancellationReason.Error){
    console.err("Error:", e.errorCode, e.errorDetails)
  }
  finalizar()
}

recognizer.sessionStopped = () => {
  finalizar()
}

//Streaming
recognizer.startContinuousRecognitionAsync(() => {}, (err) => {
  console.error("Error en el reconocimiento:", err)
  recognizer.close()
})