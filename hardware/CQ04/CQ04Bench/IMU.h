#pragma once
#include <Wire.h>
// Only for Adafruit 4503 TR-C. Independent of force packet format.
static uint8_t imuAddr;
static bool imuRead(uint8_t reg, uint8_t *p, size_t len) {
  Wire.beginTransmission(imuAddr);
  Wire.write(reg);
  if(Wire.endTransmission(false)!=0 || Wire.requestFrom(imuAddr,len)!=len) return false;
  for(size_t i=0;i<len;i++) p[i]=Wire.read();
  return true;
}
static bool imuSet(uint8_t reg,uint8_t v) {
  Wire.beginTransmission(imuAddr); Wire.write(reg); Wire.write(v);
  uint8_t check=0;
  return Wire.endTransmission()==0 && imuRead(reg,&check,1) && check==v;
}
static void initMotion() {
  if(!Wire.begin(6,7,400000)) return;
  Wire.setTimeOut(5);
  for(uint8_t a=0x6A;a<=0x6B;a++) {
    imuAddr=a; uint8_t id;
    if(imuRead(0x0F,&id,1) && id==0x6A && imuSet(0x12,0x44) &&
       imuSet(0x10,0x40) && imuSet(0x11,0x40)) {
      Serial.println("IMU,t_us,gx,gy,gz,ax,ay,az"); return;
    }
  }
  imuAddr=0; Serial.println("IMU unavailable, force only");
}
static void sampleMotion() {
  static uint32_t last=0;
  static unsigned errors=0;
  uint32_t now=micros();
  if(!imuAddr || uint32_t(now-last)<4500) return;
  last=now; uint8_t status,buf[12];
  if(!imuRead(0x1E,&status,1) || ((status&3)==3 && !imuRead(0x22,buf,12))) {
    if(++errors>=3){imuAddr=0;Serial.println("IMU offline");}
    return;
  }
  errors=0;
  if((status&3)!=3 || !Serial || Serial.availableForWrite()<64) return;
  int16_t raw[6]; memcpy(raw,buf,12);
  Serial.printf("IMU,%lu,%d,%d,%d,%d,%d,%d\n",(unsigned long)now,
      raw[0],raw[1],raw[2],raw[3],raw[4],raw[5]);
}
