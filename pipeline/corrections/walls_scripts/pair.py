import sys,cv2,numpy as np
o=sys.argv[1]; I=[cv2.resize(cv2.imread(f'R_{a}.jpg'),None,fx=.8,fy=.8,interpolation=cv2.INTER_AREA) for a in sys.argv[2:]]; cv2.imwrite(o,np.hstack(I),[1,85])
