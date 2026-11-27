import "dotenv/config"
import * as sdk from "microsoft-cognitiveservices-speech-sdk"

//lectura de .env
const { SPEECH_ENDPOINT, SPEECH_KEY, SPEECH_VOICE } = process.env

if (!SPEECH_ENDPOINT || !SPEECH_KEY){
  console.error("Faltan definir parámetros de Foundry AI")
  process.exit(1)
}


const speechConfig = sdk.SpeechConfig.fromEndpoint(
  new URL(SPEECH_ENDPOINT), SPEECH_KEY
)
speechConfig.speechSynthesisVoiceName = SPEECH_VOICE || "es-ES-XimenaNeural"

const audioConfig = sdk.AudioConfig.fromAudioFileOutput("salida.wav")
const synthesizer = new sdk.SpeechSynthesizer(speechConfig, audioConfig)


const texto = "Hola amigos, ¿COMO estan? , espero nos podamos volver a encontrar ¡pidan permiso!"

//synthesizer.speakTextAsync(texto, () => {}, () => {})

synthesizer.speakTextAsync(texto, (result) => {
  if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted){
    console.log("Audio generado, verifique salida.wav")
  }else{
    console.error("Error:", result.errorDetails)
  }
  synthesizer.close()
}, (error) => {
  console.error("Error en el servicio:", error)
  synthesizer.close()
})