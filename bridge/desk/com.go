//go:build windows

package main

// The little of COM that Windows' UI Automation needs. UI Automation is what screen readers use: every app tells Windows its buttons, boxes and words.

import (
	"errors"
	"fmt"
	"syscall"
	"unsafe"
)

type guid struct {
	a    uint32
	b, c uint16
	d    [8]byte
}

// / obj is any COM object: a pointer to a table of functions, called by number.
type obj struct{ table *[200]uintptr }

func (o *obj) call(n int, args ...uintptr) error {
	r, _, _ := syscall.SyscallN(o.table[n], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	if int32(r) < 0 {
		return hr(r)
	}
	return nil
}
func (o *obj) get(n int, args ...uintptr) (*obj, error) {
	var out *obj
	if err := o.call(n, append(args, uintptr(unsafe.Pointer(&out)))...); err != nil {
		return nil, err
	}
	if out == nil {
		return nil, errNone
	}
	return out, nil
}
func (o *obj) free() {
	if o != nil {
		syscall.SyscallN(o.table[2], uintptr(unsafe.Pointer(o)))
	}
}
func (o *obj) keep() { syscall.SyscallN(o.table[1], uintptr(unsafe.Pointer(o))) }

type hr uint32

func (h hr) Error() string { return fmt.Sprintf("Windows said 0x%08x", uint32(h)) }

var errNone = errors.New("nothing there")

type variant struct {
	vt      uint16
	_       [3]uint16
	val, hi uintptr
}

var (
	ole32        = syscall.NewLazyDLL("ole32.dll")
	oleaut       = syscall.NewLazyDLL("oleaut32.dll")
	coInit       = ole32.NewProc("CoInitializeEx")
	coCreate     = ole32.NewProc("CoCreateInstance")
	bstrNew      = oleaut.NewProc("SysAllocStringLen")
	bstrFree     = oleaut.NewProc("SysFreeString")
	bstrLen      = oleaut.NewProc("SysStringLen")
	variantClear = oleaut.NewProc("VariantClear")
	arrayDestroy = oleaut.NewProc("SafeArrayDestroy")
	clsUIA       = guid{0xe22ad333, 0xb25f, 0x460c, [8]byte{0x83, 0xd0, 0x05, 0x81, 0x10, 0x73, 0x95, 0xc9}}
	iidUIA       = guid{0x34723aff, 0x0c9d, 0x49d0, [8]byte{0x98, 0x96, 0x7a, 0xb5, 0x2d, 0xf8, 0xcd, 0x8a}} // IUIAutomation2, for the time limits
)

func bstr(s string) uintptr {
	u := syscall.StringToUTF16(s)
	r, _, _ := bstrNew.Call(uintptr(unsafe.Pointer(&u[0])), uintptr(len(u)-1))
	return r
}
func unbstr(p uintptr) string {
	if p == 0 {
		return ""
	}
	n, _, _ := bstrLen.Call(p)
	return syscall.UTF16ToString(unsafe.Slice((*uint16)(unsafe.Pointer(p)), int(n)))
}

// / arr is the start of a SAFEARRAY with one row, as UI Automation gives for runtime ids.
type arr struct {
	dims, flags uint16
	size, locks uint32
	data        uintptr
	count       uint32
	low         int32
}

func ints(p uintptr) (out []int32) {
	if p == 0 {
		return nil
	}
	a := (*arr)(unsafe.Pointer(p))
	if a.dims == 1 && a.size == 4 {
		out = append(out, unsafe.Slice((*int32)(unsafe.Pointer(a.data)), int(a.count))...)
	}
	return
}
